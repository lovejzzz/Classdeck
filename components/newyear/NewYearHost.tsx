"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { NEW_YEAR_KEY as KEY, NEW_YEAR_QUIET as QUIET, newYearNight } from "@/lib/newyear-soon";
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
  return <Safe onFail={onDone}><Show name={me.firstName ?? undefined} who={me.kind !== "teacher" ? "guest" : me.newYear?.learner ? "learner" : "teacher"} onIn={onIn} onDone={onDone} /></Safe>;
}

const load = () => import("./NewYear").then((m) => m.NewYear as Show);
const whoAmI = () => fetch("/api/auth").then((r) => r.json()) as Promise<Me>;

/** What this browser remembers of it: "guest", seen before signing in (the first account to sign in here has seen it then,
 *  and nobody after them); "done", seen, and no longer owed to an account. Null: not seen. Undefined: it can't remember. */
const noted = () => { try { return localStorage.getItem(KEY); } catch { return undefined; } };
const note = (v: "guest" | "done") => { try { localStorage.setItem(KEY, v); } catch { /* storage blocked */ } };
const tell = () => { fetch("/api/auth", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "newYearSeen" }) }).catch(() => {}); };

/**
 * The New Year welcome, by itself, through January 31, 2027 (their own date): once for each account, and once in each
 * browser for whoever isn't signed in. Entered or closed counts as seen; a window shut at its door doesn't.
 */
export function NewYearGate() {
  const path = usePathname(), asked = useRef(false), [it, setIt] = useState<{ show: Show; me: Me } | null>(null), told = useRef(false);
  const quiet = QUIET.test(path ?? "");
  // The night lies over the page before it's first seen (NEW_YEAR_SCRIPT), and here when a page is come to from another.
  // It's lifted once the show has the window, or as soon as it's known there's none to come.
  useLayoutEffect(() => { if (quiet) newYearNight(false); else if (!asked.current) newYearNight(true); }, [quiet, path]);
  useEffect(() => { if (!it) return; const id = setTimeout(() => newYearNight(false), 1200); return () => { clearTimeout(id); newYearNight(false); }; }, [it]);
  useEffect(() => {
    // (Nor inside another page, or for a browser that's being driven: nobody is watching.)
    if (quiet || asked.current || new Date() >= new Date(2027, 1, 1) || window.self !== window.top || navigator.webdriver || /bot|crawl|spider/i.test(navigator.userAgent)) return;
    const none = () => newYearNight(false);
    let alive = true;
    whoAmI().then(async (me) => {
      if (!alive) return; if (me.needsName || me.verifyNeeded) { none(); return; } // (Those come first, and start the page again.)
      if (me.kind !== "teacher") {
        if (noted() !== null) { none(); return; } // (Signed in on a later page: asked again there.)
        const show = await load(); if (!alive || QUIET.test(location.pathname)) return; // (Sent on to sign in meanwhile.)
        asked.current = true; setIt({ show, me }); return;
      }
      asked.current = true;
      if (!me.newYear?.due) { note("done"); none(); return; }
      if (noted() === "guest") { note("done"); tell(); none(); return; }
      const show = await load(); setIt({ show, me });
    }).catch(none);
    return () => { alive = false; };
  }, [quiet, path]);
  const signedIn = it?.me.kind === "teacher";
  const seen = useCallback(() => {
    if (told.current) return; told.current = true;
    if (signedIn) { note("done"); tell(); } else note("guest");
  }, [signedIn]);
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
