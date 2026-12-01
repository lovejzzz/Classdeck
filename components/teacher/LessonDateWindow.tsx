"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addDays, localDay, scheduleDates, shortDate, weekday } from "@/lib/dates";
import type { Lesson } from "@/lib/types";
import { Icon } from "../Icon";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthOf = (day: string) => day.slice(0, 7);
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-01T12:00:00`); d.setMonth(d.getMonth() + n); return d.toLocaleDateString("en-CA").slice(0, 7); };

/**
 * When a lesson meets: a month to pick its day from. Turned on, "Date the lessons after it too" dates every later
 * lesson from there, on the weekdays the class meets and skipping the days it doesn't.
 */
export function LessonDateWindow({ lessons, numbers, date, own, taken, at, onApply, onClear, onClose }: {
  /** This lesson and every later one, in order. */
  lessons: Lesson[];
  /** Each lesson's number. */
  numbers: Map<string, { n: number }>;
  /** Its date now, and whether it was set (rather than worked out from the week before). */
  date?: string;
  own: boolean;
  /** The other lessons' dates, with their names. */
  taken: Map<string, string>;
  /** The chip it opens from. */
  at: DOMRect;
  onApply: (dated: Lesson[]) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const today = localDay();
  const [day, setDay] = useState(date);
  const [ym, setYm] = useState(monthOf(date ?? today));
  const [all, setAll] = useState(false);
  const start = day ?? today;
  // The days class already meets (from the lessons' dates, when they have them), else this lesson's day.
  const [days, setDays] = useState<number[]>(() => {
    const had = [...new Set(lessons.filter((l) => l.date).map((l) => weekday(l.date!)))].sort();
    return had.length ? had : [weekday(date ?? today)];
  });
  const [skip, setSkip] = useState<string[]>([]);
  // Versions of one lesson (the same number, for different students) meet on the same day.
  const slots = [...new Set(lessons.map((l) => numbers.get(l.id)?.n ?? l.id))];
  const meets = scheduleDates(slots.length, start, days, skip);
  const dates = meets.length === slots.length ? lessons.map((l) => meets[slots.indexOf(numbers.get(l.id)?.n ?? l.id)]) : [];
  const ok = dates.length === lessons.length;
  const first = `${ym}-01`, cells: string[] = [];
  for (let d = addDays(first, -weekday(first)); cells.length < 42; d = addDays(d, 1)) cells.push(d);
  const pick = (d: string) => {
    // A day the class would meet: pressed, there's no class then (pressed again, there is).
    if (all && d !== start && (meets.includes(d) || skip.includes(d))) return setSkip((s) => (s.includes(d) ? s.filter((x) => x !== d) : [...s, d].sort()));
    if (!all) return onApply([{ ...lessons[0], date: d }]);
    if (!days.includes(weekday(d))) setDays((x) => (x.length === 1 && day && x[0] === weekday(day) ? [weekday(d)] : [...x, weekday(d)].sort()));
    setDay(d);
  };
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.maxHeight = "";
    const top = Math.max(8, Math.min(at.bottom + 6, window.innerHeight - el.offsetHeight - 8));
    el.style.top = `${top}px`;
    el.style.maxHeight = `${window.innerHeight - top - 8}px`;
  });
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", off, true); window.removeEventListener("keydown", esc); };
  }, [onClose]);
  return createPortal(
    <div ref={box} role="dialog" aria-label={`Date of ${lessons[0].title}`} className="pop fixed z-[60] w-[20rem] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-line bg-white p-3 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.35)]"
      style={{ left: Math.max(8, Math.min(at.left, window.innerWidth - 328)), top: at.bottom + 6 }}>
      <div className="flex items-center gap-1 pb-1 pl-2">
        <span className="flex-1 text-[14px] font-semibold">{new Date(`${first}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })}</span>
        <button onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month" className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="back" size={12} /></button>
        <button onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Next month" className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="arrow" size={12} /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-ink-3">{DAYS.map((d) => <span key={d} className="py-1">{d.slice(0, 2)}</span>)}</div>
      <div className="grid grid-cols-7">
        {cells.map((d) => {
          const on = d === (all ? start : day), next = all && !on && meets.includes(d), no = all && skip.includes(d), name = taken.get(d);
          return (
            <button key={d} data-day={d} onClick={() => pick(d)} aria-pressed={on || next}
              title={next ? "No class this day?" : no ? "No class. Press to meet after all" : name}
              className={`press relative flex h-10 flex-col items-center justify-center rounded-lg text-[13px] leading-none ${on ? "bg-ink text-white" : next ? "bg-[#eef0fb] font-medium text-[#4b56a8]" : `hover:bg-lane ${monthOf(d) === ym ? "text-ink" : "text-ink-3/50"}`} ${no ? "text-ink-3 line-through" : ""}`}>
              {Number(d.slice(8))}
              {d === today ? <span className={`mt-[3px] text-[9px] font-semibold leading-none ${on ? "text-white" : "text-ok"}`}>Today</span>
                : name && !all ? <span className={`mt-[3px] h-1 w-1 rounded-full ${on ? "bg-white" : "bg-ink-3"}`} /> : null}
            </button>
          );
        })}
      </div>
      {own && !all && (
        <button onClick={onClear} className="btn btn-quiet press mt-1 h-8 px-2 text-[12.5px]">Clear the date</button>
      )}
      {lessons.length > 1 && (
        <label className="mt-1 flex cursor-pointer items-center gap-2.5 border-t border-line px-2 pb-1 pt-3 text-[13px]">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-[#1b1b1a]" />
          Date the lessons after it too
        </label>
      )}
      {all && (
        <>
          <div className="px-2 pb-1 pt-2 text-[12px] text-ink-3">Class meets on</div>
          <div className="flex gap-1 px-1">
            {DAYS.map((d, i) => (
              <button key={d} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())} aria-label={d} aria-pressed={days.includes(i)}
                className={`press h-8 flex-1 rounded-lg text-[12px] ${days.includes(i) ? "bg-ink text-white" : "bg-lane text-ink-2 hover:bg-line"}`}>{d.slice(0, 2)}</button>
            ))}
          </div>
          <div className="mt-3 max-h-32 overflow-y-auto rounded-lg bg-lane/60 p-2 text-[12.5px]">
            {!days.length ? <p className="px-1 text-ink-3">Pick at least one day.</p> : lessons.map((l, i) => (
              <div key={l.id} className="flex gap-3 px-1 py-0.5">
                <span className="mono w-24 flex-none text-ink-2">{dates[i] ? shortDate(dates[i]) : "—"}</span>
                <span className="min-w-0 truncate">{l.title}</span>
              </div>
            ))}
          </div>
          <div className="px-2 pt-1.5 text-[11.5px] text-ink-3">No class one day? Press it in the calendar.</div>
          <button disabled={!ok} onClick={() => onApply(lessons.map((l, i) => ({ ...l, date: dates[i] })))} className="btn btn-dark press mt-2 h-9 w-full justify-center disabled:opacity-50">Set {lessons.length} dates</button>
        </>
      )}
    </div>,
    document.body,
  );
}
