"use client";

import { useEffect } from "react";
import "./lingering.css";

/** How long a box takes to clear (lib's one setting: the card's two boxes use it too, through Lingering). */
export const MIST_MS = 145;

/**
 * Boxes that close (menus, pop-ups, dialogs marked data-mist) don't vanish at once: as the page takes one away, it's
 * put back where it was for a moment, clearing like breath on a cold window (blurring and growing a little as it
 * fades), then goes. It can't be pressed or read out while it clears. Only a box taken away by itself clears: one that
 * goes with the page around it (leaving the page) just goes.
 */
export function MistHost() {
  useEffect(() => {
    const ghosts = new WeakSet<Node>();
    const seen = new MutationObserver((records) => {
      for (const r of records) for (const node of r.removedNodes) {
        if (!(node instanceof HTMLElement) || ghosts.has(node) || !node.hasAttribute("data-mist") || !r.target.isConnected) continue;
        const parent = r.target as Node;
        const before = r.nextSibling && r.nextSibling.parentNode === parent ? r.nextSibling : null;
        ghosts.add(node);
        // (Nothing on the page should take it for the box still open: it keeps no ids, roles or markers of its own.)
        for (const el of [node, ...node.querySelectorAll<HTMLElement>("[id], [role], [data-confirm], [data-shortcut-sheet], [data-font-list]")]) {
          el.removeAttribute("id"); el.removeAttribute("role"); el.removeAttribute("data-confirm"); el.removeAttribute("data-shortcut-sheet"); el.removeAttribute("data-font-list");
        }
        node.setAttribute("inert", "");
        node.setAttribute("aria-hidden", "true");
        node.classList.add("misting");
        node.style.setProperty("--linger", `${MIST_MS}ms`);
        parent.insertBefore(node, before);
        window.setTimeout(() => node.remove(), MIST_MS);
      }
    });
    seen.observe(document.body, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);
  return null;
}
