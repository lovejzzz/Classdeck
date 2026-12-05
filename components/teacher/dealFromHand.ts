// zoom-safe: the flying card is put in <body> (not zoomed), placed from screen rects. (See lib/zoom.ts.)
// Olive v0.1 (V3, option 4 "Dealt from her hand"): cards the teacher accepts from a list of her changes fly from the
// list to where they now sit on the map, one after another, and land with a small settle. In-progress stays in her
// hand (the Inbox); finished is on the map. Nothing moves for someone who asks for less motion, or with no map open.

/** Deal these cards from `from` (the list in the Inbox) to their places on the map, once they're there. */
export async function dealFromHand(from: HTMLElement | null, cards: { id: string; title: string }[]) {
  if (!from || !cards.length || typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const start = from.getBoundingClientRect();
  // (The map takes a moment to show what was just dealt.)
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
  for (let t = 0; t < 40 && !cards.some((c) => find(c.id)); t++) await new Promise((r) => setTimeout(r, 100));
  const shown = cards.slice(0, 12);
  await Promise.all(shown.map(async (c, i) => {
    await new Promise((r) => setTimeout(r, i * 110));
    const to = find(c.id);
    if (!to) return;
    to.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    const end = to.getBoundingClientRect();
    if (!end.width) return;
    const card = document.createElement("div");
    card.setAttribute("aria-hidden", "true");
    card.textContent = c.title;
    Object.assign(card.style, {
      position: "fixed", left: `${start.left + 12}px`, top: `${start.top + 10 + Math.min(i, 5) * 3}px`, width: "150px", height: "92px", zIndex: "90",
      padding: "10px 11px", borderRadius: "14px", background: "#fff", boxShadow: "0 18px 40px -18px rgba(30,32,80,.45), 0 0 0 1px rgba(75,86,168,.25)",
      font: "500 12px/1.3 var(--font-sans, system-ui)", color: "#1d1d1b", overflow: "hidden", pointerEvents: "none", transformOrigin: "top left",
    });
    document.body.appendChild(card);
    const dx = end.left - (start.left + 12), dy = end.top - (start.top + 10 + Math.min(i, 5) * 3);
    const sx = end.width / 150, sy = end.height / 92;
    const fly = card.animate([
      { transform: "translate(0,0) rotate(-6deg) scale(.9)", opacity: 0 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 60}px) rotate(4deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${sx}, ${sy})`, opacity: 1 },
    ], { duration: 720, easing: "cubic-bezier(.2,.8,.25,1)", fill: "forwards" });
    await fly.finished.catch(() => {});
    card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }).finished.then(() => card.remove(), () => card.remove());
    to.animate([{ transform: "scale(1.04)" }, { transform: "scale(.99)" }, { transform: "none" }], { duration: 360, easing: "ease-out" });
  }));
}
