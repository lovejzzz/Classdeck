/**
 * A card's corner label (Copy, Hold, Undealt…) that goes away goes up in smoke: its letters blur, drift up and fade,
 * and the pill thins away with them (map-cards.css, .tag-smoke).
 *
 * Any element marked `data-smoke-tag` that's taken out of the page on its own (not with the card it's on) leaves a copy
 * of itself where it was, which plays that and is gone. So it works for every such label, however it's drawn, without
 * each one having to keep itself around after it's gone.
 */
export function watchSmoke(root: HTMLElement): () => void {
  if (typeof MutationObserver === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {};
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      const parent = m.target as HTMLElement;
      // (Only where it was is still on the page: a label gone with its card isn't left behind.)
      if (!parent.isConnected) continue;
      m.removedNodes.forEach((n) => {
        if (!(n instanceof HTMLElement) || !n.hasAttribute("data-smoke-tag")) return;
        // (A label drawn beside its card, not in it (the map's Hold), names it: gone with it, not left behind either.)
        const of = n.getAttribute("data-smoke-of");
        if (of && !document.querySelector(`[data-node="${CSS.escape(of)}"]`)) return;
        const ghost = n.cloneNode(true) as HTMLElement;
        for (const a of [...ghost.attributes]) if (a.name.startsWith("data-")) ghost.removeAttribute(a.name);
        ghost.setAttribute("aria-hidden", "true");
        ghost.classList.remove("pop", "tag-bubble");
        ghost.classList.add("tag-smoke");
        ghost.style.pointerEvents = "none";
        // Its letters, each its own wisp.
        const text = ghost.textContent ?? "";
        ghost.textContent = "";
        [...text].forEach((ch, i) => {
          const s = document.createElement("span");
          s.className = "smoke-ch";
          s.textContent = ch;
          s.style.animationDelay = `${i * 50}ms`;
          s.style.setProperty("--dx", `${(i - (text.length - 1) / 2) * 3}px`);
          ghost.appendChild(s);
        });
        parent.appendChild(ghost);
        setTimeout(() => ghost.remove(), 950);
      });
    }
  });
  obs.observe(root, { childList: true, subtree: true });
  return () => obs.disconnect();
}
