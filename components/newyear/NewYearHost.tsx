"use client";

import { Component, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { NewYear } from "./NewYear";

type Show = ComponentType<Parameters<typeof NewYear>[0]>;
type Me = { kind?: string | null; firstName?: string | null; needsName?: boolean; verifyNeeded?: boolean; newYear?: { due: boolean; learner: boolean } };

/** Whatever goes wrong in the show, the page under it stays. */
class Safe extends Component<{ onFail: () => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.warn("The New Year welcome stopped:", e); this.props.onFail(); }
  render() { return this.state.bad ? null : this.props.children; }
}

/** The show over whatever page is open, which rests meanwhile: no scrolling, no keys, nothing to tab to. */
function Over({ show: Show, me, onIn, onDone }: { show: Show; me: Me; onIn?: () => void; onDone: () => void }) {
  const [had] = useState(() => document.activeElement as HTMLElement | null); // (Before the show takes the keyboard.)
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".qh-page"), was = page?.inert ?? false;
    if (page) page.inert = true;
    const still = (e: Event) => e.preventDefault();
    const key = (e: KeyboardEvent) => {
      const on = e.target as Element | null, ours = !!on?.closest?.(".ny");
      if (!ours) e.stopPropagation();
      if (ours && on!.closest(e.key === " " ? "button, input" : ".ny-sound")) return; // (A button's press, the volume.)
      if ([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault();
    };
    window.addEventListener("wheel", still, { passive: false }); window.addEventListener("keydown", key, true);
    return () => { if (page) page.inert = was; window.removeEventListener("wheel", still); window.removeEventListener("keydown", key, true); if (had?.isConnected && had !== document.body) had.focus({ preventScroll: true }); };
  }, [had]);
  return <Safe onFail={onDone}><Show name={me.firstName ?? undefined} learner={!!me.newYear?.learner} onIn={onIn} onDone={onDone} /></Safe>;
}

const load = () => import("./NewYear").then((m) => m.NewYear as Show);
const whoAmI = () => fetch("/api/auth").then((r) => r.json()) as Promise<Me>;

/**
 * The New Year welcome, by itself: once for each account, on the first page opened signed in, through January 31, 2027
 * (their own date). Entered or closed counts as seen; a window shut at its door doesn't.
 */
export function NewYearGate() {
  const path = usePathname(), asked = useRef(false), [it, setIt] = useState<{ show: Show; me: Me } | null>(null), told = useRef(false);
  // (Not over signing in, an invitation, letting an app in, or the pages anyone reads.)
  const quiet = /^\/(login|legal|privacy|terms|changelog|guest|oauth|dev)(\/|$)|^\/learn\/[^/]+\/welcome/.test(path ?? "");
  useEffect(() => {
    // (Nor inside another page, or for a browser that's being driven: nobody is watching.)
    if (quiet || asked.current || new Date() >= new Date(2027, 1, 1) || window.self !== window.top || navigator.webdriver) return;
    let alive = true;
    whoAmI().then(async (me) => {
      if (!alive || me.kind !== "teacher") return; // (Signed in on a later page: asked again there.)
      if (me.needsName || me.verifyNeeded) return; // (That comes first, and starts the page again.)
      asked.current = true;
      if (me.newYear?.due) { const show = await load(); setIt({ show, me }); }
    }).catch(() => {});
    return () => { alive = false; };
  }, [quiet, path]);
  const seen = useCallback(() => {
    if (told.current) return; told.current = true;
    fetch("/api/auth", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "newYearSeen" }) }).catch(() => {});
  }, []);
  const done = useCallback(() => { seen(); setIt(null); }, [seen]);
  return it && <Over show={it.show} me={it.me} onIn={seen} onDone={done} />;
}

/** In the changelog: the welcome again, as often as they like. */
export function PlayNewYear() {
  const [it, setIt] = useState<{ show: Show; me: Me } | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const play = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { const [show, me] = await Promise.all([load(), whoAmI().catch(() => ({}) as Me)]); setIt({ show, me }); } catch { setFailed(true); }
    setBusy(false);
  };
  const done = useCallback(() => setIt(null), []);
  return (
    <>
      <button type="button" onClick={play} aria-busy={busy} className="btn btn-ghost press mt-4">
        <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1.2v9.6a.6.6 0 0 0 .92.5l7.4-4.8a.6.6 0 0 0 0-1L1.92.7A.6.6 0 0 0 1 1.2Z" fill="currentColor" /></svg>
        Play the New Year welcome
      </button>
      {failed && <p role="alert" className="mt-2 text-[13px] text-bad">It couldn’t be loaded. Check your connection and try again.</p>}
      {it && <Over show={it.show} me={it.me} onDone={done} />}
    </>
  );
}
