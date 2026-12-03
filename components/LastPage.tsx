"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Remembers the page you were on before this one (this tab only), so Settings can take you back there. */
export function LastPage() {
  const path = usePathname();
  useEffect(() => {
    try {
      const here = location.pathname + location.search;
      const was = sessionStorage.getItem("qh:here");
      if (was && was.split("?")[0] !== location.pathname) sessionStorage.setItem("qh:prev", was);
      sessionStorage.setItem("qh:here", here);
    } catch {}
  }, [path]);
  return null;
}

/** Where "Back" should go from this page: the page before it on this site, or null. */
export function lastPage(): string | null {
  try {
    // Whichever runs first (this page or the tracker), the last page that isn't this one.
    const here = sessionStorage.getItem("qh:here"), p = here && here.split("?")[0] !== location.pathname ? here : sessionStorage.getItem("qh:prev");
    return p && p.startsWith("/") && !/^\/(login|settings)\b/.test(p) ? p : null;
  } catch { return null; }
}
