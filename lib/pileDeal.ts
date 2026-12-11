// The map's add-a-card pile, pressed: the menu opens at once, and two cards are dealt out of the pile into it, landing
// on Content and Question and turning face up as they land (design 3 of pile-click-ideas.html); then the Saved cards
// stack under them fans open (design 2 of pile-saved-close-ideas.html).
// zoom-safe: the dealt cards are drawn on document.body (outside the zoomed .qh-page), so screen pixels are theirs.
import { reducedMotion } from "./spring";

const BACK = '<svg viewBox="0 0 62 84" preserveAspectRatio="none" fill="none" style="display:block;width:100%;height:100%"><rect x="1" y="1" width="60" height="82" rx="10" fill="#2c2f52" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/><rect x="8" y="8" width="46" height="68" rx="5" stroke="#6c74b8" vector-effect="non-scaling-stroke"/><rect x="24" y="35" width="14" height="14" rx="2" fill="#6c74b8" transform="rotate(45 31 42)"/></svg>';

/** Deal into the menu that's opening: `pile` is the pile's button. Waits for the menu to be on the page. */
export function dealIntoMenu(pile: HTMLElement) {
  if (reducedMotion()) return;
  let tries = 0;
  const go = () => {
    const kinds = [...document.querySelectorAll<HTMLElement>("[data-map-pop] [data-kind-new]")];
    if (kinds.length < 2) { if (++tries < 10) requestAnimationFrame(go); return; }
    const top = pile.querySelector<SVGElement>(".pile-cards > svg:nth-child(3)");
    if (!top) return;
    // Where the kinds will be once the menu has grown: its growing is jumped to the end to measure, then put back.
    const pop = kinds[0].closest<HTMLElement>("[data-map-pop]")!;
    const grow = pop.getAnimations({ subtree: true }).filter((a) => !kinds.some((k) => (a.effect as KeyframeEffect | null)?.target === k));
    const at = grow.map((a) => a.currentTime);
    grow.forEach((a) => { a.currentTime = Number(a.effect?.getComputedTiming().endTime ?? 0); });
    const to = kinds.map((k) => k.getBoundingClientRect());
    grow.forEach((a, i) => { a.currentTime = at[i]; });
    const from = top.getBoundingClientRect();
    kinds.forEach((k, i) => {
      const t = to[i], d = i * 90, tilt = i ? 2 : -2;
      const g = document.createElement("div");
      g.setAttribute("aria-hidden", "true");
      g.innerHTML = BACK;
      Object.assign(g.style, { position: "fixed", left: "0", top: "0", zIndex: "1000", pointerEvents: "none", filter: "drop-shadow(0 10px 14px rgba(20,20,18,.28))" });
      document.body.appendChild(g);
      const end = `translate(${t.left}px,${t.top}px) rotate(${tilt}deg)`;
      const fly = g.animate([
        { transform: `translate(${from.left}px,${from.top}px) rotate(-5deg)`, width: `${from.width}px`, height: `${from.height}px` },
        { transform: end, width: `${t.width}px`, height: `${t.height}px` },
      ], { duration: 380, delay: d, easing: "cubic-bezier(.3,1.2,.5,1)", fill: "both" });
      // The kind waits face down; as the dealt card lands it turns edge-on, and the kind comes round face up.
      const wait = k.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 380 + d + 110 });
      const gone = () => { g.remove(); wait.cancel(); };
      fly.finished.then(() => {
        g.style.transformOrigin = `${t.width / 2}px ${t.height / 2}px`;
        g.animate([{ transform: `${end} perspective(600px) rotateY(0deg)` }, { transform: `${end} perspective(600px) rotateY(-90deg)` }], { duration: 120, easing: "ease-in", fill: "forwards" })
          .finished.then(() => g.remove(), () => g.remove());
        k.animate([{ transform: "perspective(600px) rotateY(90deg)" }, { transform: "perspective(600px) rotateY(0deg)" }], { duration: 300, delay: 110, easing: "cubic-bezier(.34,1.4,.64,1)", fill: "backwards" });
      }, gone);
      // (Picked, or the menu closed, before it lands: nothing is left behind.)
      window.setTimeout(gone, 1200);
    });
    // Saved cards' little stack, closed up while the two land, fans open with a snap and settles.
    const fan = [...(pop.querySelector("[data-saved-fan]")?.children ?? [])] as HTMLElement[];
    fan.forEach((c, i) => {
      const end = c.style.transform || "none", mid = (fan.length - 1) / 2;
      const deg = parseFloat(/rotate\((-?[\d.]+)deg\)/.exec(end)?.[1] ?? "0");
      c.animate([
        { transform: `translateX(${(mid - i) * 5}px) rotate(0deg)` },
        { transform: `translateX(${(mid - i) * 5}px) rotate(0deg)`, offset: 0.45 },
        { transform: `rotate(${deg * 1.8}deg) translateY(${i === Math.round(mid) ? -4 : 0}px)`, offset: 0.75 },
        { transform: end },
      ], { duration: 900, easing: "cubic-bezier(.34,1.4,.64,1)" });
    });
  };
  requestAnimationFrame(go);
}
