"use client";

import { useState } from "react";
import { localDay, scheduleDates, shortDate, weekday } from "@/lib/dates";
import type { Lesson } from "@/lib/types";
import { Icon } from "../Icon";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Date a lesson and every lesson after it from a timetable: the first class, the weekdays class meets, and days with
 * no class. Shows the dates before setting them.
 */
export function ScheduleDialog({ lessons, numbers, start: startAt, onApply, onClose }: {
  /** This lesson and every later one, in order. */
  lessons: Lesson[];
  /** Each lesson's number. */
  numbers: Map<string, { n: number }>;
  start?: string;
  onApply: (dated: Lesson[]) => void;
  onClose: () => void;
}) {
  const [start, setStart] = useState(startAt ?? localDay());
  // The days class already meets (from the lessons' dates, when they have them), else the first class's day.
  const [days, setDays] = useState<number[]>(() => {
    const had = [...new Set(lessons.filter((l) => l.date).map((l) => weekday(l.date!)))].sort();
    return had.length ? had : [weekday(startAt ?? localDay())];
  });
  const [skip, setSkip] = useState<string[]>([]);
  const [off, setOff] = useState("");
  // Versions of one lesson (the same number, for different students) meet on the same day.
  const slots = [...new Set(lessons.map((l) => numbers.get(l.id)?.n ?? l.id))];
  const class_ = scheduleDates(slots.length, start, days, skip);
  const dates = class_.length === slots.length ? lessons.map((l) => class_[slots.indexOf(numbers.get(l.id)?.n ?? l.id)]) : [];
  const ok = dates.length === lessons.length && lessons.length > 0;
  return (
    <div className="pop mt-2 max-h-[calc(100dvh-8rem)] w-[30rem] max-w-[92vw] overflow-y-auto rounded-xl border border-line bg-white p-4 shadow-[0_16px_40px_-20px_rgba(20,20,18,0.35)]" role="dialog" aria-label="Schedule lessons">
      <div className="mb-3 flex items-center">
        <span className="flex-1 text-[14px] font-semibold">Schedule {lessons.length === 1 ? "this lesson" : `${lessons.length} lessons`}</span>
        <button onClick={onClose} aria-label="Close" className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="x" size={13} /></button>
      </div>
      <label className="block text-[12.5px] font-medium text-ink-2">First class
        <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} className="field mt-1 h-9 w-full" />
      </label>
      <div className="mt-3 text-[12.5px] font-medium text-ink-2">Class meets on</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {DAYS.map((d, i) => (
          <button key={d} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())} aria-pressed={days.includes(i)}
            className={`press h-8 w-12 rounded-lg text-[12.5px] transition-colors ${days.includes(i) ? "bg-ink text-white" : "bg-lane text-ink-2 hover:bg-line"}`}>{d}</button>
        ))}
      </div>
      <div className="mt-3 text-[12.5px] font-medium text-ink-2">No class on <span className="font-normal text-ink-3">(holidays, optional)</span></div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        {skip.map((d) => (
          <span key={d} className="chip h-7 gap-1 bg-lane text-[12px]">{shortDate(d)}
            <button onClick={() => setSkip(skip.filter((x) => x !== d))} aria-label={`Class on ${shortDate(d)} after all`} className="text-ink-3 hover:text-ink"><Icon name="x" size={10} /></button>
          </span>
        ))}
        <input type="date" value={off} onChange={(e) => setOff(e.target.value)} aria-label="A day with no class" className="field h-8 w-40 py-0" />
        <button disabled={!off || skip.includes(off)} onClick={() => { setSkip([...skip, off].sort()); setOff(""); }} className="btn btn-ghost press h-8 px-2.5 text-[12px] disabled:opacity-50"><Icon name="plus" size={11} /> Add</button>
      </div>
      <div className="mt-4 max-h-44 overflow-y-auto rounded-lg bg-lane/60 p-2 text-[12.5px]">
        {!days.length ? <p className="px-1 text-ink-3">Pick at least one day class meets.</p> : lessons.map((l, i) => (
          <div key={l.id} className="flex gap-3 px-1 py-0.5">
            <span className="mono w-28 flex-none text-ink-2">{dates[i] ? shortDate(dates[i]) : "—"}</span>
            <span className="min-w-0 truncate">{l.title}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button onClick={onClose} className="btn btn-quiet press h-9">Cancel</button>
        <button disabled={!ok} onClick={() => onApply(lessons.map((l, i) => ({ ...l, date: dates[i] })))} className="btn btn-dark press h-9 disabled:opacity-50">Set {lessons.length} date{lessons.length === 1 ? "" : "s"}</button>
      </div>
    </div>
  );
}
