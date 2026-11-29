"use client";

import { useRouter } from "next/navigation";
import { Icon } from "./Icon";

/** Back to the page you came from, at a page's top left. Opened on its own (a link, a new tab): back to the home page. */
export function BackButton() {
  const router = useRouter();
  function back() {
    const nav = (window as { navigation?: { canGoBack?: boolean } }).navigation;
    const inside = nav?.canGoBack ?? (document.referrer.startsWith(window.location.origin) && window.history.length > 1);
    if (inside) router.back();
    else router.push("/");
  }
  return <button type="button" onClick={back} className="btn btn-quiet press h-9 gap-1.5 px-3 text-[13px]"><Icon name="back" size={15} /> Back</button>;
}
