"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { uploadFile } from "@/lib/client";
import { toast } from "@/lib/toast";
import { CARD_COLORS, suitOfCard } from "@/lib/ui";
import type { Module } from "@/lib/types";
import { skinPicture } from "@/lib/finishes";
import { clamp, onFrame, reducedMotion, Spring } from "@/lib/spring";
import { JELLY } from "@/lib/jelly";

/** A button set into a corner of the card, on white and in the card's dark colour, so it reads on any colour, foil or photo.
 *  With a mouse it shows while the pointer is on the card (or it has the focus); a touch screen has no hover, so it's always there. */
// Small until pointed at: then the one under the pointer grows. (The ::before is a bigger target round it.)
const corner = "press absolute z-10 grid h-6 w-6 place-items-center rounded-[7px] bg-white transition-[transform,opacity,box-shadow] duration-200 ease-[var(--ease-spring)] hover:scale-[1.28] focus-visible:scale-[1.28] before:absolute before:-inset-1.5 before:content-['']";
const onHover = "focus-visible:opacity-100 [@media(hover:hover)]:not-focus-visible:opacity-0 [@media(hover:hover)]:group-hover/look:opacity-100!";

/** The ⋮ in a card's top right corner: opens its picture and colour. It's on the card, so it tilts with it. */
export function LookTrigger({ open, onToggle, tint }: { open: boolean; onToggle: () => void; tint: string }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onToggle(); }} aria-label="Card picture and colour" aria-expanded={open} title="Picture and colour"
      data-look-trigger style={{ color: tint }}
      className={`${corner} right-1 top-1 shadow-[0_1px_3px_rgba(20,20,18,0.22)] hover:shadow-[0_2px_6px_rgba(20,20,18,0.34)] ${open ? "ring-2 ring-current" : onHover}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4.5" r="2.3" /><circle cx="12" cy="12" r="2.3" /><circle cx="12" cy="19.5" r="2.3" /></svg>
    </button>
  );
}

/** Two corners of a frame, opposite each other: apart (make it bigger), or turned in (smaller). */
export const Corners = ({ in: inward = false, size = 16, weight = 2 }: { in?: boolean; size?: number; weight?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {inward ? <path d="M14.5 3v6.5H21M9.5 21v-6.5H3" /> : <path d="M13.5 4H20v6.5M10.5 20H4v-6.5" />}
  </svg>
);
/** In the card's top left corner: folds it away to the side, so there's more room to write. */
export function MiniTrigger({ onMini, tint }: { onMini: () => void; tint: string }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onMini(); }} aria-label="Minimize the card" title="Minimize" style={{ color: tint }}
      className={`${corner} left-1 top-1 hidden shadow-[0_1px_3px_rgba(20,20,18,0.22)] hover:shadow-[0_2px_6px_rgba(20,20,18,0.34)] md:grid ${onHover}`}><Corners in size={13} weight={2.6} /></button>
  );
}
/** Over a card that's folded away: the whole of it brings it back. */
export function MiniCover({ onBig, tint }: { onBig: () => void; tint: string }) {
  // The pointer that just pressed Minimize is still over the card while it shrinks away (.editor-mini, 0.42s): its
  // hover (the white wash and the corners) waits till the card has settled, or it flashes white on the way down.
  const [settled, setSettled] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSettled(true), reducedMotion() ? 0 : 450); return () => clearTimeout(t); }, []);
  return (
    <button onClick={onBig} aria-label="Show the card" title="Show the card" className={`absolute inset-0 z-20 hidden place-items-center rounded-[14px] outline-offset-4 focus-visible:bg-white/75 md:grid [&>span]:opacity-0 focus-visible:[&>span]:opacity-100 ${settled ? "hover:bg-white/75 hover:[&>span]:opacity-100" : ""}`}>
      <span className="transition-opacity" style={{ color: tint }}><Corners size={110} weight={3} /></span>
    </button>
  );
}

/** The star in a card's bottom left corner: keeps a copy in Saved cards (filled once there’s one; pressed again, it’s taken out). */
export function SaveStar({ saved, onSave, tint }: { saved: boolean; onSave: () => unknown; tint: string }) {
  const [busy, setBusy] = useState(false);
  const label = saved ? "In Saved cards. Press to take it out" : "Save to Saved cards";
  return (
    <button disabled={busy} onClick={async (e) => { e.stopPropagation(); setBusy(true); try { await onSave(); } finally { setBusy(false); } }}
      aria-label={label} title={label} style={{ color: tint }} className={`${corner} bottom-1 left-1 shadow-[0_1px_3px_rgba(20,20,18,0.22)] hover:shadow-[0_2px_6px_rgba(20,20,18,0.34)] ${busy ? "opacity-50" : onHover}`}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.8l2.85 5.9 6.45.9-4.7 4.5 1.15 6.45L12 17.5l-5.75 3.05L7.4 14.1 2.7 9.6l6.45-.9z" /></svg>
    </button>
  );
}

/** In a card's other bottom corner (the Library's editor): send it to someone, sealed in a card pack. */
export function ShareCorner({ onShare, tint }: { onShare: () => unknown; tint: string }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); void onShare(); }} aria-label="Share" title="Share: send it to someone in a card pack" style={{ color: tint }}
      className={`${corner} bottom-1 right-1 shadow-[0_1px_3px_rgba(20,20,18,0.22)] hover:shadow-[0_2px_6px_rgba(20,20,18,0.34)] ${onHover}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M14 4.5 21 10.5 14 16.5V13c-5 0-8.5 1.6-11 6 .6-6.5 4.3-10.6 11-11z" /></svg>
    </button>
  );
}

/**
 * Beside the card (to its right, or under it where there is no room; never over it), a tall panel: a picture for the card (upload one, or use one of its
 * own), then its colour, three to a row: nine soft washes, gold, silver and platinum, and three holographic foils.
 */
export function LookPanel({ m, onLook, onClose, inline = false }: { m: Module; onLook: (look: Module["look"]) => void; onClose: () => void; /** Always open, in the page under the card (the Library), not a menu. */ inline?: boolean }) {
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const swatches = useRef<HTMLDivElement>(null);
  const look = m.look ?? {};
  const pictures = (m.attachments ?? []).filter((a) => a.kind === "image" && a.url !== look.image);
  const family = suitOfCard({ ...m, look: undefined });
  // A look with nothing in it is no look at all; the family's own colour is no colour of its own.
  // (Its picture tile and the word above its title are part of its look too, and stay.)
  const put = (next: Module["look"]) => onLook(next && Object.values(next).some((v) => v !== undefined) ? next : undefined);

  // Beside the card, unless that's past the edge of what it's in (a narrow window, larger text): then under it, as on a
  // phone. (Past the edge, its box scrolled sideways to show it, and pushed the card's words out of view.) Then, if
  // it opened out of sight, into view.
  const [below, setBelow] = useState(false);
  useLayoutEffect(() => {
    if (inline) return;
    const b = box.current;
    if (!b) return;
    let p = b.parentElement;
    while (p && !/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowX)) p = p.parentElement;
    // zoom-safe: two of the page's own rects compared with each other, both in the same (zoomed) space.
    const over = !!p && b.getBoundingClientRect().right > p.getBoundingClientRect().right - 2;
    if (over) setBelow(true);
    const f = requestAnimationFrame(() => box.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }));
    return () => cancelAnimationFrame(f);
  }, [inline]);
  useEffect(() => {
    if (inline) return;
    // (The card's own picture tile is part of how it looks: pressing it opens the pictures under the card (under this,
    // when this is under the card) and leaves this open, rather than closing it, which slid the card back from under the
    // press so the press went nowhere.)
    const away = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!box.current?.contains(t) && !t.closest("[data-look-trigger], .art-pick")) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc, true); };
  }, [onClose, inline]);

  async function upload(f: File) {
    if (!f.type.startsWith("image/")) return toast("Pick a picture (JPG, PNG, GIF or WebP)", { icon: "image", tone: "plain" });
    setBusy(true);
    const r = await uploadFile(f);
    setBusy(false);
    if (!r.ok) return toast(r.error, { icon: "x", tone: "bad" });
    put({ ...look, image: r.url, pos: undefined });
  }

  return (
    <div ref={box} role={inline ? "group" : "menu"} aria-label="Card picture and colour" style={below ? { left: 0, right: 0, top: "calc(100% + 12px)", width: 132 } : undefined}
      className={inline ? "flex w-full flex-col gap-2 rounded-2xl border border-line bg-white p-2.5" : "pop absolute inset-x-0 top-[calc(100%+12px)] z-20 mx-auto flex w-[132px] scroll-mb-6 after:absolute after:top-full after:h-6 after:w-px after:content-[''] lg:after:hidden flex-col gap-2 rounded-2xl border border-line bg-white p-2 lg:inset-x-auto lg:left-[calc(100%+8px)] lg:top-0 lg:w-[110px] shadow-[0_24px_60px_-20px_rgba(20,20,18,0.45)]"}>
      {/* Picture, and beside it (once the card has a picture of its own) the way back to its own art. */}
      <div className="flex gap-1.5">
        {/* With the way back beside it, Picture is just its icon and the two share the row. */}
        <button role="menuitem" disabled={busy} onClick={() => file.current?.click()} title={look.image ? "Change the picture" : "Upload a picture"} aria-label={look.image ? "Change the picture" : "Picture"}
          className="press flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-[12px] text-ink-2 hover:border-ink/40 hover:text-ink disabled:opacity-50">
          <Icon name={busy ? "clock" : "image"} size={look.image ? 14 : 13} />{look.image ? null : busy ? "…" : "Picture"}
        </button>
        {look.image && (
          <button role="menuitem" onClick={() => put({ ...look, image: undefined, pos: undefined })} aria-label="Back to the card’s own art" title="Back to the card’s own art"
            className="press grid h-9 min-w-0 flex-1 place-items-center rounded-lg bg-lane text-ink-2 ring-1 ring-line hover:text-ink"><Icon name="reset" size={14} /></button>
        )}
      </div>
      {pictures.length > 0 && (
        <div className={`grid gap-1.5 ${inline ? "grid-cols-6" : "grid-cols-3"}`}>
          {pictures.slice(0, 6).map((a) => (
            <button key={a.id} role="menuitem" onClick={() => put({ ...look, image: a.url, pos: undefined })} aria-label={`Use ${a.name || "this picture"}`} title={`Use ${a.name || "this picture"}`}
              className="press aspect-square overflow-hidden rounded-md ring-1 ring-line hover:ring-2 hover:ring-[#4b56a8]/50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <div ref={swatches} className={`relative grid gap-1.5 ${inline ? "grid-cols-6 px-0.5" : "grid-cols-3"}`} role="group" aria-label="Card colour">
        <SwatchRing grid={swatches} at={CARD_COLORS.findIndex((c) => (!c.foil && c.tint === family.tint ? !look.color || look.color === c.id : look.color === c.id))} />
        {CARD_COLORS.map((c) => {
          // The family's own colour is the one a card has with no colour set.
          const own = !c.foil && c.tint === family.tint;
          const on = own ? !look.color || look.color === c.id : look.color === c.id;
          return (
            <button key={c.id} role="menuitemradio" aria-checked={on} onClick={() => put({ ...look, color: own ? undefined : c.id })} title={own ? `${c.name} (its own colour)` : c.name} aria-label={c.name}
              className="press relative aspect-square rounded-full transition-transform hover:scale-110 aria-checked:outline-none!"
              // (The picked one's dark ring is SwatchRing, which slides from one to the next: no second one for the focus.)
              style={{ background: (c.foil && skinPicture(c.id, true)) || c.cover, boxShadow: c.frame ? "inset 0 0 0 2px rgba(255,255,255,0.65), 0 1px 3px rgba(0,0,0,0.18)" : `inset 0 0 0 1.5px ${c.tint}55` }}>
              {!c.frame && <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: c.tint }} />}
            </button>
          );
        })}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
    </div>
  );
}

/**
 * The dark ring round the picked colour: one ring that slides to the next pick (lib/jelly.ts), stretching long and thin
 * on the way and wobbling once as it arrives. Placed by the swatches' offsets, which are the page's own pixels.
 */
function SwatchRing({ grid, at }: { grid: React.RefObject<HTMLDivElement | null>; at: number }) {
  const ring = useRef<HTMLSpanElement>(null);
  const st = useRef<{ x: Spring; y: Spring; wob: Spring; size: number; angle: number; off: (() => void) | null; placed: boolean } | null>(null);
  st.current ??= { x: new Spring(0, JELLY.ring.k, JELLY.ring.c), y: new Spring(0, JELLY.ring.k, JELLY.ring.c), wob: new Spring(0, JELLY.wobble.k, JELLY.wobble.c), size: 0, angle: 0, off: null, placed: false };
  useEffect(() => {
    const s = st.current!;
    const place = () => {
      const b = grid.current?.querySelectorAll<HTMLElement>("[role=menuitemradio]")[at];
      const el = ring.current;
      if (!b || !el) { if (el) el.style.opacity = "0"; return; }
      s.size = b.offsetWidth + 8;
      el.style.width = el.style.height = `${s.size}px`;
      el.style.opacity = "1";
      s.x.target = b.offsetLeft - 4;
      s.y.target = b.offsetTop - 4;
      // The first time (and with less movement) it's simply there.
      if (!s.placed || reducedMotion()) { s.x.snap(s.x.target); s.y.snap(s.y.target); s.wob.snap(0); s.placed = true; draw(); return; }
      if (s.off) return;
      s.off = onFrame((dt) => {
        const vx0 = s.x.v, vy0 = s.y.v;
        s.x.step(dt); s.y.step(dt);
        const v = Math.hypot(s.x.v, s.y.v);
        if (v > 30) s.angle = Math.atan2(s.y.v, s.x.v);
        // Slowing down as it arrives squashes it along its path; then it wobbles back.
        const along = v > 1 ? (((s.x.v - vx0) / dt) * s.x.v + ((s.y.v - vy0) / dt) * s.y.v) / v : 0;
        if (along < 0) s.wob.v += 0.0016 * -along * dt;
        s.wob.step(dt);
        draw();
        if (s.x.resting && s.y.resting && s.wob.resting) { s.off?.(); s.off = null; }
      });
    };
    const draw = () => {
      const el = ring.current;
      if (!el) return;
      const str = clamp(Math.hypot(s.x.v, s.y.v) / 1400, 0, 0.35), w = clamp(s.wob.x, -0.18, 0.18);
      el.style.transform = `translate(${s.x.x}px, ${s.y.x}px) rotate(${s.angle}rad) scale(${1 + str - w}, ${1 - str * 0.45 + w * 0.6})`;
    };
    place();
    // (A new size, the menu laid out again: there at once. Its first report, on observing, isn't a change.)
    let first = true;
    const ro = new ResizeObserver(() => { if (first) { first = false; return; } s.placed = false; place(); });
    if (grid.current) ro.observe(grid.current);
    return () => ro.disconnect();
  }, [at, grid]);
  useEffect(() => () => { const s = st.current; s?.off?.(); if (s) s.off = null; }, []);
  return <span ref={ring} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-10 rounded-full border-2 border-[#1b1b1a] opacity-0" />;
}
