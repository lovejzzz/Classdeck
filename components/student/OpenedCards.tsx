"use client";
// zoom-safe: only compares screen rects with each other. (See lib/zoom.ts.)

import { CardFace } from "../cards/CardFace";
import { CARD_SIZE } from "@/lib/cards";
import type { Course } from "@/lib/types";
import { Icon } from "../Icon";

/** The card face drawn at full size, shown at this share of it (so it is exactly the card, small). */
const SCALE = 0.5;
const { w: W, h: H } = CARD_SIZE.comfortable;

/**
 * The cards an answer (or a score) just opened, shown on the card that opened them: each a small copy of the real card
 * that tilts in with a foil shine and a NEW ribbon, its title under it, all centred (the card around them eases taller to
 * make room: Lift). Pressing one shows it on the board.
 */
export function OpenedCards({ cards, course, caption, fresh = true }: {
  cards: { id: string; title: string }[]; course: Course; caption: string;
  /** Just opened (this answer): it comes in, with NEW on it. Coming back to the card later, they're just there. */
  fresh?: boolean;
}) {
  const modules = course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
  const shown = cards.slice(0, 3);
  // Pressing one: this card closes, the new one lands in its place on the board, and then it opens.
  const show = (id: string) => window.dispatchEvent(new CustomEvent("questhand:open-card", { detail: id }));
  return (
    <div>
      <div className="pt-3">
        <div className="flex flex-col items-center rounded-2xl bg-[linear-gradient(160deg,#f6f3ff,#fdf2f6_55%,#f1f9ff)] px-4 pb-4 pt-5 text-center">
          <div className="flex items-start justify-center gap-5">
            {shown.map((c0, i) => {
              const m = modules.find((x) => x.id === c0.id);
              // (A card's own title when none came with it; a lesson's or a week's name.)
              const c = { ...c0, title: c0.title || m?.title || course.weeks.flatMap((w) => [w, ...w.lessons]).find((u) => u.id === c0.id)?.title || "Your new card" };
              return (
                <button key={c.id} type="button" onClick={() => show(c.id)} aria-label={`Open “${c.title}”`}
                  className="group flex w-[120px] flex-col items-center [perspective:600px]" style={{ "--d": `${i * 140}ms` } as React.CSSProperties}
                  // Under the pointer it comes up a little and leans toward it, like the card in the editor.
                  onPointerMove={(e) => {
                    const t = e.currentTarget.querySelector<HTMLElement>("[data-tilt]");
                    if (!t || e.pointerType !== "mouse") return;
                    const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
                    t.style.transform = `rotateX(${-y * 20}deg) rotateY(${x * 20}deg) translateY(-6px) scale(1.1)`;
                  }}
                  onPointerLeave={(e) => { const t = e.currentTarget.querySelector<HTMLElement>("[data-tilt]"); if (t) t.style.transform = ""; }}>
                  <span className={`${fresh ? "opened-card" : ""} relative block`} style={{ width: W * SCALE, height: H * SCALE }}>
                  <span data-tilt className="relative block h-full w-full transition-transform duration-300 ease-[var(--ease-spring)] [transform-style:preserve-3d]">
                    <span className={`${fresh ? "opened-shine" : ""} absolute inset-0 overflow-hidden rounded-[9px] shadow-[0_10px_22px_-10px_rgba(20,20,18,0.5)]`}>
                      {m ? (
                        <span className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${SCALE})` }}><CardFace m={m} /></span>
                      ) : (
                        // A whole lesson or week: a card back with its name.
                        <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-ink text-white/85"><Icon name="layers" size={18} /><span className="text-[9px] uppercase tracking-[0.14em]">Lesson</span></span>
                      )}
                    </span>
                    {fresh && <span className="opened-ribbon absolute -left-2.5 top-2 rounded-[4px] bg-[#d6336c] px-1.5 py-[1px] text-[9.5px] font-extrabold tracking-[0.06em] text-white shadow-[0_2px_5px_rgba(0,0,0,0.2)]">NEW</span>}
                  </span>
                  </span>
                  <span className={`${fresh ? "opened-title" : ""} mt-2.5 line-clamp-2 text-[13px] font-semibold leading-snug text-ink`}>{c.title}</span>
                </button>
              );
            })}
          </div>
          <span className={`${fresh ? "opened-title" : ""} mt-1.5 text-[12.5px] text-ink-2`}>{cards.length > 3 ? `${caption} · and ${cards.length - 3} more on your board` : caption}</span>
        </div>
      </div>
    </div>
  );
}
