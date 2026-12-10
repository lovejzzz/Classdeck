"use client";
// The student's weeks, down the window's left edge: the same pull-out panel as the course map's contents
// (components/teacher/CourseMap.tsx), with the same marker and motion. Each week's lessons with how many cards are
// done: green when all are, amber for an earlier lesson that isn't. Picking a lesson shows its week on Today. On a
// phone there's no edge to reach for: the weeks are a row of chips instead.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { toPage } from "@/lib/zoom";

export type WeekItem = {
  id: string;
  label: string;
  lessons: { id: string; title: string; n: number; t: number; today?: boolean; behind?: boolean; opens?: string }[];
};

const MOVE = "0.42s cubic-bezier(0.22, 1, 0.36, 1)";
const PANEL = 262;

/** A lesson's count: green once every card is done, amber for an earlier lesson with cards left. */
function Count({ n, t, behind }: { n: number; t: number; behind?: boolean }) {
  if (!t) return null;
  const done = n >= t;
  return <span className={done ? "text-ok" : behind ? "text-[#b7791f]" : ""}>{n}/{t}</span>;
}

export function WeekList({ weeks, viewing, here, picked, shelf, onPick, onShelf }: {
  weeks: WeekItem[];
  /** The week shown on Today now. */
  viewing: string;
  /** This week: marked with a line when another is being looked at. */
  here: string;
  /** The lesson picked last (today's, until one is): the one lit up. */
  picked?: string;
  /** The Shelf's card count, when there is one. */
  shelf?: number;
  onPick: (weekId: string, lessonId: string) => void;
  onShelf?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Into <body>: the page it pushes aside would otherwise carry it along.
  const [ready, setReady] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- document.body exists only in the browser
  useEffect(() => setReady(true), []);
  const timer = useRef(0);
  const show = () => { window.clearTimeout(timer.current); setOpen(true); };
  const hide = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), 280); };
  // It pushes the page aside as it comes, and the page goes back as it goes (as the course map's does).
  useEffect(() => {
    const page = document.querySelector<HTMLElement>("[data-student-page]");
    if (!page) return;
    page.style.transition = `translate ${MOVE}`;
    // (The panel is in <body>, so its width is in screen pixels; the page may be zoomed for bigger text: lib/zoom.ts.)
    const by = Math.max(0, PANEL + 14 - (page.querySelector<HTMLElement>("[data-week-edge]")?.getBoundingClientRect().left ?? 0));
    page.style.translate = open ? `${toPage(by, page)}px 0` : "0 0";
    if (open) document.documentElement.style.overflowX = "clip";
    const t = open ? 0 : window.setTimeout(() => { page.style.translate = ""; page.style.transition = ""; document.documentElement.style.overflowX = ""; }, 460);
    return () => window.clearTimeout(t);
  }, [open]);
  useEffect(() => () => { document.documentElement.style.overflowX = ""; }, []);
  if (!ready || (weeks.length < 2 && shelf === undefined)) return null;
  return createPortal(
    <div data-week-list className="group fixed bottom-0 left-0 top-0 z-30 hidden overflow-hidden sm:block" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
      style={{ width: open ? 300 : 22, transition: `width ${MOVE}` }}>
      <span aria-hidden="true" className={`absolute left-[4px] top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 text-ink/45 transition-[opacity,color] duration-300 group-hover:text-ink/75 ${open ? "opacity-0" : "opacity-100"}`}>
        <span className="h-9 w-[5px] rounded-full bg-current" />
        <Icon name="chevron" size={16} strokeWidth={3} className="-rotate-90" />
        <span className="h-9 w-[5px] rounded-full bg-current" />
      </span>
      <nav aria-label="Weeks" className="absolute bottom-3 left-2.5 top-3 w-[252px] overflow-y-auto overflow-x-hidden rounded-2xl bg-white/[0.97] py-2 pl-1 shadow-[0_0_0_1px_rgba(20,20,18,0.06),0_2px_4px_rgba(20,20,18,0.04),0_12px_28px_-6px_rgba(20,20,18,0.14),0_28px_56px_-20px_rgba(20,20,18,0.18)] backdrop-blur"
        style={{ opacity: open ? 1 : 0, transform: open ? "none" : `translateX(-${PANEL}px)`, transition: `opacity 0.16s ease, transform ${MOVE}`, pointerEvents: open ? "auto" : "none" }}>
        {weeks.map((w) => {
          const real = w.lessons.filter((l) => !l.opens);
          const all = real.length > 0 && real.every((l) => l.t > 0 && l.n >= l.t);
          const behind = real.some((l) => l.behind && l.n < l.t);
          return (
            <div key={w.id} className="px-2 pb-2">
              <div className="flex items-center gap-1.5 truncate px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3" title={w.label}>
                {w.label}
                {all && <Icon name="check" size={11} strokeWidth={2.6} className="text-ok" />}
                {!all && behind && <span className="h-1.5 w-1.5 rounded-full bg-[#b7791f]" aria-label="cards left" />}
              </div>
              {w.lessons.map((l) => {
                const on = w.id === viewing && !l.opens && (picked ? l.id === picked : !!l.today);
                return (
                  <button key={l.id} disabled={!!l.opens} onClick={() => { onPick(w.id, l.id); setOpen(false); }} aria-current={on && l.today ? "page" : undefined}
                    className={`press flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors disabled:cursor-default disabled:opacity-45 ${on ? "bg-[#eef0fb] text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"} ${l.today && w.id !== viewing ? "shadow-[inset_2px_0_0_var(--color-ink,#1b1b1a)]" : ""}`}>
                    <span className="min-w-0 flex-1">
                      <span className={`block leading-snug ${on ? "font-medium" : ""}`}>{l.title}</span>
                      <span className="mono block text-[10.5px] text-ink-3">{l.opens ? `Opens ${l.opens}` : <>{l.today ? "Today · " : ""}<Count n={l.n} t={l.t} behind={l.behind} /></>}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
        {shelf !== undefined && (
          <>
            <div className="mx-4 mb-2 h-px bg-line" />
            <button onClick={() => { onShelf?.(); setOpen(false); }} className="press mx-2 flex w-[calc(100%-1rem)] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-ink-2 hover:bg-lane hover:text-ink">
              <span className="rounded-md border border-line-strong bg-white px-1.5 text-[11.5px] font-semibold leading-[18px] text-ink">Shelf</span>
              <span className="mono text-[10.5px] text-ink-3">{shelf} card{shelf === 1 ? "" : "s"}</span>
            </button>
          </>
        )}
        {weeks.some((w) => w.id === here) && viewing !== here && <span className="sr-only">You’re looking at an earlier week</span>}
      </nav>
    </div>, document.body);
}

/** On a phone: the weeks as a row of chips. */
export function WeekChips({ weeks, viewing, onPick }: { weeks: WeekItem[]; viewing: string; onPick: (weekId: string, lessonId: string) => void }) {
  if (weeks.length < 2) return null;
  return (
    <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:hidden" role="tablist" aria-label="Weeks">
      {weeks.map((w) => {
        const real = w.lessons.filter((l) => !l.opens), on = w.id === viewing;
        const behind = real.some((l) => l.behind && l.n < l.t), later = !real.length;
        return (
          <button key={w.id} role="tab" aria-selected={on} disabled={later} onClick={() => onPick(w.id, real[0].id)}
            className={`press flex h-7 flex-none items-center gap-1.5 rounded-full px-3 text-[12px] font-medium disabled:opacity-45 ${on ? "bg-ink text-white" : "bg-white text-ink-2 shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]"}`}>
            {w.label}{behind && <span className="h-1.5 w-1.5 rounded-full bg-[#b7791f]" />}
          </button>
        );
      })}
    </div>
  );
}
