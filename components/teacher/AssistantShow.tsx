"use client";

// An assistant showing its teacher where something is on the site: the Inbox steps aside, the page dims around the
// place it means (a ring that breathes, its face and a line beside it), and, when it helps, a closer look (the place
// drawn bigger) or a picture of it kept in the conversation. It can also press a tab or a zoom button for them.
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Assistant } from "@/lib/assistants";
import { goUrl, spotOf, type Go, type Spot } from "@/lib/spots";
import { AssistantFace } from "../AssistantFace";
import { clickOn, handIs, mouseHome, pointAt } from "./OliveHand";
import { zoomOf } from "@/lib/zoom";

export type Show = { spot: string; say?: string; magnify?: boolean; shot?: boolean; press?: boolean; go?: Go };
/** Who's showing: enough to draw them in the bubble. */
type Who = Pick<Assistant, "name" | "face"> & { id?: string };
/** Places it may press for the teacher: moving around, never changing anything. (Delete course… only opens the box
 *  where the teacher types the course's name: deleting it stays theirs.) */
const PRESSABLE = new Set(["delete-course", "deleted-courses", "map-tab", "students-tab", "schedule-tab", "settings-tab", "zoom-in", "zoom-out", "fit-map", "search-cards", "details-tab", "answers-tab", "grade-tab", "access-tab", "export", "history", "card-look", "card-more", "student-view", "trash", "inbox", "inbox-all", "inbox-notify", "new-message", "ai-row", "mcp", "schedule-next-month"]);

/** The place on the page, read the way a person reads it (its role and name), never inside the Inbox. */
export function findSpot(s: Spot): HTMLElement | undefined {
  const sel = s.role === "tab" ? "[role=tab]" : s.role === "group" ? "[role=group],[role=region],[role=radiogroup]" : s.role === "field" ? "input,select,textarea" : s.role === "list" ? "ul[aria-label],ol[aria-label],[role=list]"
    : s.role === "heading" ? "h1,h2,h3,h4" : s.role === "area" ? "[aria-label]:not(button):not(a):not(input):not(select):not(textarea):not([role=tab])" : "button,[role=button],a";
  // (Places in the Inbox are looked for in it; others never are.)
  const inbox = s.page === "inbox" ? null : document.querySelector("[role=dialog][aria-label=Inbox]");
  for (const el of document.querySelectorAll<HTMLElement>(sel)) {
    if (inbox?.contains(el) || el.closest("[data-assistant-show]")) continue;
    const name = (el.getAttribute("aria-label") || el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const r = el.getBoundingClientRect();
    if (s.name.test(name) && r.width > 0 && r.height > 0) return el;
  }
  return undefined;
}

type Showing = { a: Who; show: Show; onShot?: (blob: Blob) => void };
let current: Showing | null = null;
const subs = new Set<() => void>();
const set = (x: Showing | null) => { current = x; subs.forEach((f) => f()); };
/** Show the teacher a place (the Inbox, if open, steps aside until they press Got it). */
export function showSpot(a: Who, show: Show, onShot?: (blob: Blob) => void) {
  // On another page: go there first, and show it once that page is up (the page carries it across in this tab).
  if (show.go) {
    const url = goUrl(show.go), here = location.pathname + location.search + location.hash;
    const there = new URL(url, location.origin);
    // (The address can still name a card whose window just closed, after Update, say: that's not being there.)
    const shut = there.searchParams.has("card") && !document.querySelector("[data-editor-window]");
    if (shut && there.pathname + there.search + there.hash === here && softGo) {
      const go = softGo;
      go(location.pathname);
      setTimeout(() => go(there.pathname + there.search + there.hash), 200);
      setTimeout(() => showSpot(a, { ...show, go: undefined }, onShot), 900);
      return;
    }
    if (there.pathname + there.search + there.hash !== here && !(there.pathname === location.pathname && !there.search && !there.hash)) {
      // (Only what's open on this page changes, a card, say: moved there in the page, so an open Inbox stays open.)
      if (there.pathname === location.pathname && softGo) {
        softGo(there.pathname + there.search + there.hash);
        setTimeout(() => showSpot(a, { ...show, go: undefined }, onShot), 700);
        return;
      }
      try { sessionStorage.setItem(PENDING, JSON.stringify({ a: { name: a.name, face: a.face }, show: { ...show, go: undefined }, at: Date.now() })); } catch { /* shows nothing after, then */ }
      location.assign(url);
      return;
    }
  }
  // (A place in the Inbox is shown with the Inbox open.)
  if (spotOf(show.spot)?.page !== "inbox") window.dispatchEvent(new CustomEvent("questhand:inbox-aside", { detail: true }));
  set({ a, show, onShot });
}
const PENDING = "questhand:show";
/** The page's own router, for moving within a page without loading it again (set by the layer while it's mounted). */
let softGo: ((url: string) => void) | null = null;
const useShowing = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => null);

/** In place of a picture the page can't copy (one from another site): a plain grey dot. */
const BLANK = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#d9d8d2"/></svg>');
/** A picture of the place, with a ring drawn round it (and a little room around), as a PNG. */
async function capture(el: HTMLElement): Promise<{ blob: Blob; url: string } | undefined> {
  const { toCanvas } = await import("html-to-image");
  // What the picture is taken of: the open window it's in, or the page's main part, or (in the header, say) the whole page.
  const main = document.querySelector("main") as HTMLElement | null;
  const box = (el.closest("[role=dialog]") as HTMLElement | null) ?? (main?.contains(el) ? main : document.body);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  // The ring is drawn on the place itself while the picture is taken, so it's exactly round it in the picture.
  const was = { outline: el.style.outline, offset: el.style.outlineOffset };
  el.style.outline = "3px solid #4b56a8"; el.style.outlineOffset = "4px";
  let canvas: HTMLCanvasElement;
  try { canvas = await toCanvas(box, { pixelRatio: ratio, cacheBust: false, imagePlaceholder: BLANK, filter: (n) => !(n instanceof HTMLElement && n.dataset?.assistantShow !== undefined) }); }
  finally { el.style.outline = was.outline; el.style.outlineOffset = was.offset; }
  // Where the place is in the picture, and a crop around it. (The picture is drawn at the box's layout size; the place
  // is measured on the screen, which a bigger text size zooms: lib/zoom.ts.)
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), z = zoomOf(box);
  const x = ((r.left - b.left) / z) * ratio, y = ((r.top - b.top) / z) * ratio, w = (r.width / z) * ratio, h = (r.height / z) * ratio;
  const pad = 220 * ratio;
  const cx = Math.max(0, x - pad), cy = Math.max(0, y - pad * 0.6);
  const cw = Math.min(canvas.width - cx, w + pad * 2), ch = Math.min(canvas.height - cy, h + pad * 1.2);
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const g = out.getContext("2d");
  if (!g) return undefined;
  g.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
  const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/png"));
  return blob ? { blob, url: out.toDataURL("image/png") } : undefined;
}

/** The spotlight, wherever it's asked for (mounted once with the Inbox). */
export function AssistantShowLayer() {
  const router = useRouter();
  useEffect(() => { softGo = (url) => router.push(url, { scroll: false }); return () => { softGo = null; }; }, [router]);
  const showing = useShowing();
  // Something to show that was asked for on the page before (it took the teacher here): shown once this page is up.
  useEffect(() => {
    let raw: string | null = null;
    try { raw = sessionStorage.getItem(PENDING); } catch { /* none */ }
    if (!raw) return;
    const p = JSON.parse(raw) as { a: Who; show: Show; at: number };
    if (Date.now() - p.at > 60_000) { try { sessionStorage.removeItem(PENDING); } catch { /* fine */ } return; }
    // Taken only when it's shown (an effect run twice must not lose it).
    const t = setTimeout(() => { try { sessionStorage.removeItem(PENDING); } catch { /* fine */ } set({ a: p.a, show: p.show }); }, 1800);
    return () => clearTimeout(t);
  }, []);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [missing, setMissing] = useState(false);
  const [closer, setCloser] = useState<string | null>(null);
  // The closer look couldn't be taken: no promise of one.
  const [noPic, setNoPic] = useState(false);
  useEffect(() => {
    if (!showing) return;
    const spot = spotOf(showing.show.spot);
    let gone = false, placed = false;
    let el = spot && findSpot(spot);
    // (A button that only shows on hover, like a card's ⋮, shows while it's pointed at.)
    const hidden = el && getComputedStyle(el).opacity === "0" ? el : null;
    if (hidden) hidden.style.setProperty("opacity", "1", "important");
    void (async () => {
      setRect(null); setMissing(false); setCloser(null); setNoPic(false);
      // (A place in a card whose window has just closed, after Update, say, while the address still names the card: the
      // card is opened again in the page, and the place looked for once it's up.)
      const card = new URLSearchParams(location.search).get("card");
      // (A place in her own corner of the Inbox, her conversation or notebook: the Inbox opens at her first.)
      if (!el && spot && showing.a.id && (spot.id === "inbox-talk" || spot.id === "inbox-keeps")) {
        window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: showing.a.id, cancelable: true }));
        for (let i = 0; i < 20 && !gone && !(el = findSpot(spot)); i++) await new Promise((r) => setTimeout(r, 100));
        if (gone) return;
      }
      if (!el && spot?.page === "editor" && card && !document.querySelector("[data-editor-window]")) {
        // As the teacher opens it: its card's Edit on the map (changing the address quickly back and forth can be taken as
        // no change at all); the address only if the card isn't on the map.
        const node = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(card)}"]`);
        const edit = node?.querySelector<HTMLElement>("[aria-label^='Edit ']");
        if (edit) { edit.scrollIntoView({ block: "center" }); edit.click(); }
        for (let i = 0; i < 15 && !gone && !document.querySelector("[data-editor-window]"); i++) await new Promise((r) => setTimeout(r, 100));
        if (!document.querySelector("[data-editor-window]") && softGo) {
          const go = softGo, here = location.pathname + location.search;
          go(location.pathname);
          await new Promise((r) => setTimeout(r, 600));
          go(here);
        }
        for (let i = 0; i < 30 && !gone && !(el = findSpot(spot)); i++) await new Promise((r) => setTimeout(r, 100));
        if (gone) return;
      }
      if (!el) { setMissing(true); return; }
      el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
      await new Promise((r) => setTimeout(r, 450));
      if (gone) return;
      placed = true;
      setRect(el.getBoundingClientRect());
      // Her pointer goes to it: it presses it for them, or points at it.
      handIs(showing.a);
      if (showing.show.press && PRESSABLE.has(showing.show.spot)) { await new Promise((r) => setTimeout(r, 300)); if (gone) return; await clickOn(el); await new Promise((r) => setTimeout(r, 300)); if (!gone) setRect(el.getBoundingClientRect()); }
      else void pointAt(el, 6000);
      if (showing.show.magnify || showing.show.shot) {
        const pic = await capture(el).catch(() => undefined);
        if (gone) return;
        if (!pic) { setNoPic(true); return; }
        if (showing.show.magnify) setCloser(pic.url);
        if (showing.show.shot) showing.onShot?.(pic.blob);
      }
    })();
    // The ring follows the place while it's shown (the map pans and zooms on its own, so there's no scroll to hear).
    let frame = 0, last = "";
    const follow = () => {
      if (gone || !el) return;
      if (placed) {
        const r = el.getBoundingClientRect();
        const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`;
        if (key !== last) { last = key; setRect(r); }
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    // (Pointed at, not pressed: once the place is pressed, by them or by her, it's done its job.)
    const pressed = (e: Event) => { if (placed && el && !showing.show.press && e.target instanceof Node && el.contains(e.target)) setTimeout(done, 150); };
    document.addEventListener("click", pressed, true);
    return () => { gone = true; cancelAnimationFrame(frame); document.removeEventListener("click", pressed, true); if (placed) mouseHome(200); hidden?.style.removeProperty("opacity"); };
  }, [showing]);
  useEffect(() => {
    if (!showing) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [showing]);
  if (!showing || typeof document === "undefined") return null;
  const { a, show } = showing;
  const spot = spotOf(show.spot);
  const pad = 8;
  const hole = rect ? { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 } : null;
  // The bubble goes below the place, or above it near the bottom of the screen; kept on screen.
  const vw = window.innerWidth, vh = window.innerHeight, bw = Math.min(340, vw - 24);
  const below = !hole || hole.top + hole.height + 220 < vh;
  const left = hole ? Math.max(12, Math.min(vw - bw - 12, hole.left + hole.width / 2 - bw / 2)) : (vw - bw) / 2;
  const top = hole ? (below ? hole.top + hole.height + 14 : undefined) : vh / 2 - 80;
  const bottom = hole && !below ? vh - hole.top + 14 : undefined;
  const where = spot?.page === "editor" ? "in a card (open one on the Map)" : spot?.page === "course" ? "in a course (open one from Your courses)" : spot?.page === "home" ? "on Your courses" : "";
  return createPortal(
    <div data-assistant-show="" className="fixed inset-0 z-[95]" role="dialog" aria-modal="true" aria-label={`${a.name} shows you`}>
      {hole
        ? <div className="assistant-spot pointer-events-none fixed rounded-[14px]" style={{ ...hole, boxShadow: "0 0 0 9999px rgba(20,20,18,0.45)" }} />
        : <div className="fixed inset-0 bg-[rgba(20,20,18,0.45)]" />}
      {/* (A press on the place itself is theirs: it goes through to it, and the bubble has done its job.) */}
      <div className="absolute inset-0" onClick={(e) => {
        const inHole = hole && e.clientX >= hole.left && e.clientX <= hole.left + hole.width && e.clientY >= hole.top && e.clientY <= hole.top + hole.height;
        const el = inHole && spot ? findSpot(spot) : undefined;
        done();
        if (el) setTimeout(() => el.click(), 0);
      }} />
      <div className="assistant-bubble fixed rounded-2xl bg-white p-3 text-[13px] shadow-[0_18px_40px_-16px_rgba(20,20,18,0.55)]" style={{ left, top, bottom, width: bw }}>
        <div className="flex items-start gap-2.5">
          <AssistantFace face={a.face} size={30} />
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-medium text-ink-3">{a.name}</p>
            <p className="leading-relaxed text-ink">{missing ? `${show.say ? `${show.say} ` : ""}It isn’t on this page: it’s ${where || "on another page"}.` : show.say || spot?.what}</p>
          </div>
        </div>
        {closer && <img src={closer} alt={`A closer look at ${spot?.what ?? "it"}`} className="mt-2.5 max-h-56 w-full rounded-xl border border-line object-contain" />}
        {show.magnify && !closer && !missing && !noPic && <p className="mt-2 text-[11.5px] text-ink-3">Taking a closer look…</p>}
        <div className="mt-2.5 flex justify-end"><button type="button" onClick={done} className="btn btn-dark press h-8 px-3.5 text-[12.5px]" autoFocus>Got it</button></div>
      </div>
    </div>,
    document.body,
  );
}
/** Finished looking: the Inbox comes back where it was. */
function done() {
  set(null);
  window.dispatchEvent(new CustomEvent("questhand:inbox-aside", { detail: false }));
}
