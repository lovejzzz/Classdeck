"use client";

import { useEffect } from "react";
import { pressJelly } from "@/lib/jelly";
import "./jelly.css";

/**
 * Every `.press` control squashes under the finger (lib/jelly.ts): a little lower and wider from its bottom edge, and a
 * small rebound when let go. One listener for the whole site; `data-no-jelly` on a control (or around it) opts out.
 */
export function JellyPress() {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.(".press") as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true" || (e.target as Element).closest("[data-no-jelly]") || el.closest("[data-no-jelly]")) return;
      const release = pressJelly(el);
      const up = () => {
        release();
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
      };
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", up, true);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, []);
  return null;
}
