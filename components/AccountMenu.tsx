"use client";

import { OkBoxes } from "./teacher/OkBox";
// (An AI in the teacher's browser that can use a page's own tools gets Questhand's: components/SiteTools.tsx.)
import { SiteTools } from "./SiteTools";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Inbox, type InboxData } from "./MessageThread";
import { Icon } from "./Icon";
import { PhotoButton } from "./PhotoPicker";
import { PackArrivals, rememberName } from "./CardPack";
import { BoxArrivals } from "./BoxArrivals";
import { OliveDock, useCall } from "./teacher/VoiceTalk";
import { isCovered, startPeek } from "@/lib/peek";
import { zoomOf } from "@/lib/zoom";
import { createPortal } from "react-dom";

type Me = { kind: "teacher" | "student" | null; name?: string; email?: string; picture?: string | null; courseId?: string; studentId?: string; courseTitle?: string };

// Who's signed in, kept for the whole visit: every page's photo shows at once instead of waiting for /api/auth again.
let known: Me | null = null;
const knownSubs = new Set<() => void>();
const KEY = "qh-me";
function knownNow() {
  if (known === null && typeof window !== "undefined") { try { const s = sessionStorage.getItem(KEY); if (s) known = JSON.parse(s); } catch {} }
  return known;
}
function setKnown(m: Me | null) {
  known = m;
  try { if (m) sessionStorage.setItem(KEY, JSON.stringify(m)); else sessionStorage.removeItem(KEY); } catch {}
  knownSubs.forEach((f) => f());
}
/** Forget who was signed in (signing out). */
export const forgetMe = () => { try { sessionStorage.removeItem("qh-dock"); } catch {} setKnown(null); };

/** The signed-in person's photo (or initial) with a small menu: who they are, and Sign out. Shows nothing when signed out. */
export function AccountMenu({ className = "", inboxElsewhere = false }: { className?: string; /** The page has its own Inbox button: no count on the photo, no Inbox in the menu. */ inboxElsewhere?: boolean }) {
  const me = useSyncExternalStore((f) => { knownSubs.add(f); return () => knownSubs.delete(f); }, knownNow, () => null);
  // (Not data-mist: it has a closing of its own, and the page's mist would play a second one after it.)
  // The menu: closed, open, or closing (drawn a moment longer, going back into the photo). One state, changed only by
  // the presses themselves, so it's never drawn, gone and drawn again as it closes.
  const [menu, setMenu] = useState<"closed" | "open" | "closing">("closed");
  const menuNow = useRef(menu), closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const to = (m: "closed" | "open" | "closing") => { menuNow.current = m; setMenu(m); };
  const open = menu === "open";
  const setOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(menuNow.current === "open") : v;
    clearTimeout(closing.current);
    if (next) return to("open");
    if (menuNow.current !== "open") return;
    to("closing");
    closing.current = setTimeout(() => { if (menuNow.current === "closing") to("closed"); }, 260);
  }, []);
  const callNow = useCall(), talking = callNow.state === "on";
  const onBoard = usePathname()?.startsWith("/learn/") ?? false;
  // (Only drawn in the open menu, after the page has loaded, so reading it here is safe.)
  const [canAsk, setCanAsk] = useState(() => typeof Notification !== "undefined" && Notification.permission === "default");
  const [broken, setBroken] = useState(false);
  // Messages: the unread count on the photo, and the inbox once it's opened.
  const [inbox, setInbox] = useState<InboxData | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const loadInbox = useCallback(() => { fetch("/api/inbox").then((r) => (r.ok ? r.json() : null)).then((d) => d && setInbox(d)).catch(() => {}); }, []);
  const box = useRef<HTMLDivElement>(null);
  // Opened from under a window's dimmed backdrop (pressed there, the press is passed on to the photo): the menu is drawn
  // over the backdrop, under the photo, and the window stays open.
  // (Decided as it opens, and kept till it's closed: drawn somewhere else as it closes, it would start closing again.)
  const [over, setOver] = useState(false);
  const place = (menu: React.ReactElement) => {
    if (!over || typeof document === "undefined") return menu;
    const b = box.current?.querySelector('[aria-label^="Account:"]'), r = b?.getBoundingClientRect(), z = zoomOf(b);
    return createPortal(<div style={{ position: "fixed", zIndex: 2147483001, top: r ? (r.bottom + 8) / z : 56, right: r ? (window.innerWidth - r.right) / z : 16, zoom: z }}>{menu}</div>, document.body);
  };
  // (Under a window's dimmed backdrop, their photo and Olive come back in their colours with the mouse on them.)
  useEffect(() => { startPeek(); }, []);
  useEffect(() => {
    fetch("/api/auth").then((r) => r.json()).then((j) => { rememberName(j?.name); if (JSON.stringify(j) !== JSON.stringify(known)) setKnown(j); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!me?.kind) return;
    loadInbox();
    const t = setInterval(() => { if (document.visibilityState === "visible") loadInbox(); }, 30_000);
    return () => clearInterval(t);
  }, [me?.kind, loadInbox]);
  const unread = inboxElsewhere ? 0 : inbox?.unread ?? 0;
  useEffect(() => {
    if (!open) return;
    // (The photo window is drawn outside the menu: pressing in it isn’t pressing away.)
    // (Pressed on the photo itself, even through a window's backdrop: that press toggles it, so it isn't pressing away.)
    const onPhoto = (e: PointerEvent) => { const r = box.current?.querySelector('[aria-label^="Account:"]')?.getBoundingClientRect(); return !!r && e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4; };
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !onPhoto(e) && !(e.target as Element).closest?.("[data-photo-picker], [data-account-menu]") && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", off);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc); };
  }, [open]);
  // Until we know who's signed in, the photo's place is kept, so nothing on the page moves when it arrives.
  if (!me) return <div aria-hidden="true" className={`h-9 w-9 flex-none ${className}`} />;
  // Signed out: nothing to show, but the row keeps its height.
  if (!me.kind || !me.name) return <div aria-hidden="true" className={`h-9 w-0 ${className}`} />;
  async function signOut() {
    await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
    forgetMe();
    window.location.href = "/";
  }
  const face = (size: number) =>
    me.picture && !broken ? (
      // eslint-disable-next-line @next/next/no-img-element -- a small remote profile photo
      <img src={me.picture} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} className="rounded-full object-cover" style={{ width: size, height: size }} />
    ) : (
      <span className="inline-flex items-center justify-center rounded-full bg-ink font-medium text-white" style={{ width: size, height: size, fontSize: size * 0.45 }} aria-hidden="true">{me.name!.slice(0, 1).toUpperCase()}</span>
    );
  return (
    <div ref={box} className={`relative flex items-center gap-2 ${className}`}>
      {/* Cards someone sent sealed in a pack open over the page, and are kept into this photo. */}
      {me.kind === "teacher" && <><PackArrivals /><BoxArrivals /></>}
      <button onClick={(e) => { if (menuNow.current !== "open") setOver(isCovered(e.currentTarget)); setOpen((o) => !o); }} aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${me.name}`}
        className="press relative flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line hover:ring-line-strong">
        {/* On a call: their photo grows a little with their voice. */}
        {talking ? <span data-level="me" className="olive-speak flex rounded-full">{face(32)}</span> : face(32)}
        {unread > 0 && <span className="mono absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d64545] px-1 text-[10px] font-semibold text-white ring-2 ring-white" aria-label={`${unread} unread messages`}>{unread}</span>}
      </button>
      {/* Their assistant, asleep by the photo until pressed (and on a call, here from page to page). */}
      {me.kind === "teacher" && <><OliveDock /><OkBoxes /><SiteTools /></>}
      {menu !== "closed" && place(
        <div data-account-menu role="menu" className={`${open ? "pop" : "account-menu-out"} origin-top-right ${over ? "" : "absolute right-0 top-11 z-40"} w-60 rounded-xl border border-line bg-white p-1.5 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.35)]`}>
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            {me.kind === "teacher" ? (
              // Press the photo to choose another.
              <PhotoButton picture={me.picture} onPicked={(u) => { setBroken(false); if (me) setKnown({ ...me, picture: u }); }} iconSize={13}>{face(36)}</PhotoButton>
            ) : face(36)}
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-medium">{me.name}</div>
              <div className="truncate text-[12px] text-ink-3">{me.kind === "teacher" ? me.email : `Student · ${me.courseTitle ?? ""}`}</div>
            </div>
          </div>
          <div className="my-1 border-t border-line" />
          {!inboxElsewhere && <button role="menuitem" onClick={() => { setOpen(false); setInboxOpen(true); loadInbox(); }} className="press flex w-full items-center rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-lane">
            <span className="flex-1">Inbox</span>
            {unread > 0 && <span className="mono rounded-full bg-[#4b56a8] px-1.5 text-[11px] text-white">{unread}</span>}
          </button>}
          {me.kind === "teacher" && <Link role="menuitem" href="/" onClick={() => setOpen(false)} className="press block rounded-lg px-2.5 py-2 text-[13px] hover:bg-lane">Your courses</Link>}
          {me.kind === "teacher" && <Link role="menuitem" href="/library" onClick={() => setOpen(false)} className="press block rounded-lg px-2.5 py-2 text-[13px] hover:bg-lane">Library</Link>}
          {me.kind === "teacher" && <Link role="menuitem" href="/settings" onClick={() => setOpen(false)} className="press block rounded-lg px-2.5 py-2 text-[13px] hover:bg-lane">Settings</Link>}
          {me.kind === "student" && <Link role="menuitem" href={`/learn/${me.courseId}/${me.studentId}`} onClick={() => setOpen(false)} className="press block rounded-lg px-2.5 py-2 text-[13px] hover:bg-lane">My cards</Link>}
          {onBoard && canAsk && (
            // On a student's board: a system notification when the teacher sends a reminder and the tab is in the background.
            <button role="menuitem" onClick={async () => { setOpen(false); setCanAsk((await Notification.requestPermission()) === "default"); }} className="press flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-lane">
              <Icon name="clock" size={13} className="text-ink-3" /> Turn on reminders
            </button>
          )}
          <button role="menuitem" onClick={signOut} className="press block w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-lane">Sign out</button>
        </div>
      )}
      {inboxOpen && <Inbox data={inbox} onClose={() => { setInboxOpen(false); loadInbox(); }} onChanged={loadInbox} />}
    </div>
  );
}
