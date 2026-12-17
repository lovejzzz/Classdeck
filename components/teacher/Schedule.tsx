"use client";
// zoom-safe: rows are measured with offsetHeight (page pixels); the drag label is drawn into <body>; the edge scroll only compares the pointer with the window. (See lib/zoom.ts.)

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { addDays, breaks, daysBetween, dayRange, lessonDates, localDay, parseDay, shortDate, weekday, weekEnd, weekStarts } from "@/lib/dates";
import { withHeld, type Held } from "@/lib/held";
import { marked, numberIn, weekVersions } from "@/lib/numbers";
import { op } from "@/lib/client";
import { dismiss, toast as say } from "@/lib/toast";
import type { Course, Module } from "@/lib/types";
import { Icon } from "../Icon";

let lastSaid = 0;
/** One notice at a time: a new one takes the last one's place. */
const toast = (...a: Parameters<typeof say>) => { if (lastSaid) dismiss(lastSaid); lastSaid = say(...a); };

/** Days given or taken away: by week, lesson and card. */
type Change = { weeks?: Record<string, string | null>; lessons?: Record<string, string | null>; cards?: Record<string, string | null> };
type Kind = "week" | "lesson" | "due";
type Row = { kind: Kind; id: string; title: string; date?: string; end?: string; own: boolean; week: string; lesson?: string; /** Where a day that isn't its own comes from, or goes back to. */ auto?: string; early?: boolean };
type Cal = { id: string; title: string; items: { date: string; kind: "lesson" | "due"; title: string }[]; weeks: { date: string; title: string }[] };

type Step = { label: string; to: Change; back: Change };
/** What can be undone and redone, by course: it's still there after looking at another tab. */
const histories = new Map<string, { past: Step[]; next: Step[] }>();
const NARROW = "(max-width: 1023px)";
const useMedia = (query: string) => useSyncExternalStore((f) => { const m = window.matchMedia(query); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => window.matchMedia(query).matches, () => false);

const INK = "#4b56a8";
/** The other courses' colours. */
const TINTS = ["#a0561f", "#287670", "#8a4a9c", "#9a6a14", "#3d6fa8", "#9c4a5b", "#5b7a2e"];
const monthOf = (d: string) => d.slice(0, 7);
const shiftMonth = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number), k = y * 12 + m - 1 + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`; };

const patch = (course: Course, c: Change): Course => ({
  ...course,
  weeks: course.weeks.map((w) => ({
    ...w,
    ...(c.weeks && w.id in c.weeks ? { date: c.weeks[w.id] ?? undefined } : {}),
    lessons: w.lessons.map((l) => ({
      ...l,
      ...(c.lessons && l.id in c.lessons ? { date: c.lessons[l.id] ?? undefined } : {}),
      modules: c.cards && l.modules.some((m) => m.id in c.cards!) ? l.modules.map((m): Module => (m.id in c.cards! ? { ...m, due: c.cards![m.id] ?? undefined } : m)) : l.modules,
    })),
  })),
});

/**
 * When everything is: the course as a list (weeks, lessons, and a lesson's cards when it's opened) beside a month with
 * all the teacher's courses. What's in the list is dragged to its day, and what's on the calendar to another one, or back
 * to the list to have none; all that moves with it is shown while it's dragged. A day can be typed in the list too.
 * Without a mouse, a press on a row opens a month to pick from. A week that moves takes what's in it, and every week
 * after it, along.
 */
export function Schedule({ course: saved, held, readOnly, focus, onChanged }: { course: Course; held?: Held[]; readOnly: boolean; focus: { id: string; at: number } | null; onChanged: () => unknown }) {
  const today = localDay();
  // What was just changed shows at once; the saved course has it a moment later.
  const [ahead, setAhead] = useState<Change[]>([]);
  const course = useMemo(() => ahead.reduce(patch, withHeld(saved, held ?? [])), [saved, held, ahead]);
  const starts = useMemo(() => weekStarts(course), [course]);
  const dates = useMemo(() => lessonDates(course), [course]);
  /** Lessons opened in the list: all their cards show, to be given a due date. */
  const [opened, setOpened] = useState<string[]>([]);
  /** What the drag in hand would change, shown before it's let go. */
  const [preview, setPreview] = useState<Change | null>(null);
  const seen = useMemo(() => (preview ? patch(course, preview) : course), [course, preview]);

  const rows = useMemo(() => {
    const shown = marked(seen.weeks), out: Row[] = [], starts = weekStarts(seen), dates = lessonDates(seen);
    seen.weeks.forEach((w, wi) => {
      // (The Shelf has no days: lib/shelf.ts.)
      if (w.shelf) return;
      const s = starts.get(w.id);
      out.push({ kind: "week", id: w.id, title: shown[wi].title, date: s?.date, end: s && weekEnd(s.date, starts.values()), own: !!s?.own, week: w.id, auto: wi && s ? `7 days after ${shown[wi - 1].title}` : undefined });
      w.lessons.forEach((l, li) => {
        const d = dates.get(l.id);
        out.push({ kind: "lesson", id: l.id, title: shown[wi].lessons[li].title || "Untitled lesson", date: d?.date, own: !!d?.own, week: w.id, lesson: l.id, auto: wi && d ? "Same day as the week before" : undefined });
        for (const m of l.modules) if (m.due || (opened.includes(l.id) && m.type !== "group")) out.push({ kind: "due", id: m.id, title: m.title || "Untitled card", date: m.due, own: true, week: w.id, lesson: l.id, early: !!m.due && !!d && m.due < d.date });
      });
    });
    return out;
  }, [seen, opened]);

  /** Days with no class, by the week after them. */
  const gaps = useMemo(() => breaks(seen), [seen]);
  const gapList = [...new Map([...gaps.values()].map((g) => [g.from, g])).values()];
  const [sel, setSel] = useState<string | null>(focus?.id ?? null);
  const cur = rows.find((r) => r.id === sel);
  const narrow = useMedia(NARROW), coarse = useMedia("(pointer: coarse)");
  /** Days are picked in a sheet, not dragged to. */
  const tap = narrow || coarse;
  /** With the keyboard: Enter on a day gives it to the row chosen in the list. */
  const [ready, setReady] = useState(() => !!focus && !starts.has(focus.id) && !dates.has(focus.id));
  const armed = ready && !!cur && !readOnly && !tap;
  /** On a phone: the row whose day is being picked, and the day being looked at. */
  const [sheet, setSheet] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const [ym, setYm] = useState(() => monthOf((focus && rows.find((r) => r.id === focus.id)?.date) || (rows.some((r) => r.kind === "week" && r.date && r.date <= today && r.end! >= today) ? today : undefined) || rows.find((r) => r.kind === "week" && r.end && r.end >= today)?.date || rows.find((r) => r.date)?.date || today));
  /** Turns the calendar to a day, unless it's on the page already. */
  const show = (d?: string) => { if (d && !document.querySelector(`[data-cal-day="${d}"]`)) setYm(monthOf(d)); };
  const list = useRef<HTMLDivElement>(null);
  const toRow = useCallback((id: string) => requestAnimationFrame(() => list.current?.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" })), []);
  useEffect(() => { if (focus) toRow(focus.id); }, [focus, toRow]);
  // The list opens on the week it is.
  const here = rows.findLast((r) => r.kind === "week" && r.date && r.date <= today)?.id;
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current) return;
    placed.current = true;
    const el = here && !focus ? list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(here)}"]`) : undefined;
    if (el && list.current) list.current.scrollTop = el.offsetTop;
  }, [here, focus]);
  const choose = (id: string | null, see = false) => {
    setSel(id);
    setReady(!see);
    const d = rows.find((r) => r.id === id)?.date;
    show(d);
    if (id && see) toRow(id);
  };

  // —— Changing days, with undo and redo ——
  const past = useRef<Step[]>(histories.get(saved.id)?.past ?? []), next = useRef<Step[]>(histories.get(saved.id)?.next ?? []);
  const [counts, setCounts] = useState(() => { const h = histories.get(saved.id); return { undo: h?.past.length ?? 0, redo: h?.next.length ?? 0 }; });
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const send = (c: Change, was?: Change): Promise<{ prev: Change; skipped: number } | null> => {
    setAhead((a) => [...a, c]);
    // One at a time, in order.
    const go = turn.current.then(async () => {
      const r = await op<{ ok?: boolean; error?: string; prev?: Change; skipped?: number }>(saved.id, { op: "schedule", ...c, ...(was ? { was } : {}) }).catch(() => ({ ok: false, error: "Can’t reach the server", prev: undefined, skipped: 0 }));
      if (r.ok === false) toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
      await onChanged();
      setAhead((a) => a.filter((x) => x !== c));
      return r.ok === false ? null : { prev: r.prev ?? {}, skipped: r.skipped ?? 0 };
    });
    turn.current = go;
    return go;
  };
  const count = () => { histories.set(saved.id, { past: past.current, next: next.current }); setCounts({ undo: past.current.length, redo: next.current.length }); };
  const size = (c: Change) => [c.weeks, c.lessons, c.cards].reduce((n, x) => n + Object.keys(x ?? {}).length, 0);
  /** Due dates go along: by as many days as their lesson (or, while that has no day, its week) moved. Their week's days gone: theirs too. */
  const settle = (c: Change): Change => {
    const after = patch(course, c), s2 = weekStarts(after), d2 = lessonDates(after), cards: Record<string, string | null> = {};
    for (const w of course.weeks) for (const l of w.lessons) {
      const wa = starts.get(w.id)?.date, wb = s2.get(w.id)?.date, la = dates.get(l.id)?.date, lb = d2.get(l.id)?.date;
      const gone = !!wa && !wb, by = la && lb ? daysBetween(la, lb) : wa && wb && !lb ? daysBetween(wa, wb) : 0;
      if (gone || by) for (const m of l.modules) if (m.due) cards[m.id] = gone ? null : addDays(m.due, by);
    }
    return { ...c, cards: { ...cards, ...c.cards } };
  };
  /** How many other weeks, lessons and due dates a change moves, in words. */
  const reach = (c: Change, self: string): { weeks: number; lessons: number; due: number } => {
    const after = patch(course, c), s2 = weekStarts(after), d2 = lessonDates(after);
    return {
      weeks: course.weeks.filter((w) => w.id !== self && starts.get(w.id)?.date !== s2.get(w.id)?.date).length,
      lessons: course.weeks.flatMap((w) => w.lessons).filter((l) => l.id !== self && dates.get(l.id)?.date !== d2.get(l.id)?.date).length,
      due: Object.keys(c.cards ?? {}).filter((k) => k !== self).length,
    };
  };
  const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const apply = async (label: string, c: Change, note?: string) => {
    if (readOnly || !size(c)) return;
    const back = await send(c);
    if (!back) return;
    const step: Step = { label, to: c, back: back.prev };
    past.current = [...past.current, step].slice(-100);
    next.current = [];
    count();
    // What else moved is said, with a way back.
    if (note) toast(note, { icon: "check", tone: "plain", action: { label: "Undo", run: () => { if (past.current.at(-1) === step) keys.current.undo(); } } });
  };
  const step = async (from: typeof past, to: typeof past, which: "back" | "to", said: string) => {
    const x = from.current[from.current.length - 1];
    if (!x) return;
    from.current = from.current.slice(0, -1);
    count();
    // Only what's still as it was left: a day someone else has changed since stays theirs.
    const r = await send(x[which], x[which === "back" ? "to" : "back"]);
    if (!r) { from.current = [...from.current, x]; count(); return; }
    if (r.skipped < size(x[which])) to.current = [...to.current, x];
    count();
    toast(r.skipped ? `${r.skipped < size(x[which]) ? `${said}, except what` : "What"} has been changed since${r.skipped < size(x[which]) ? "" : " stays"}` : `${said}: ${x.label}`, { icon: "reset", tone: "plain" });
  };
  const undo = () => void step(past, next, "back", "Undone"), redo = () => void step(next, past, "to", "Redone");
  const keys = useRef({ undo, redo });
  useEffect(() => { keys.current = { undo, redo }; });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      // (While a day is being typed, it takes back what's typed.)
      if ((e.target as HTMLElement).dataset?.typing) return;
      e.preventDefault();
      if (e.shiftKey) keys.current.redo(); else keys.current.undo();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  /** What giving a row a day (null: none of its own) changes, or why it can't have it. */
  const plan = (r: Row, day: string | null): { label: string; c: Change; note?: string } | { why: string } => {
    const wi = course.weeks.findIndex((w) => w.id === r.week), w = course.weeks[wi], start = starts.get(w.id)?.date;
    const go = (label: string, c: Change) => {
      const all = settle(c), n = reach(all, r.id);
      const also = r.kind === "due" ? "" : r.kind === "week" ? [n.weeks && many(n.weeks, "other week"), !n.weeks && n.lessons && many(n.lessons, "lesson"), n.due && many(n.due, "due date")].filter(Boolean).join(" and ") : [n.lessons && many(n.lessons, "other lesson"), n.due && many(n.due, "due date")].filter(Boolean).join(" and ");
      return { label, c: all, note: also ? `${!day ? r.auto ? "Worked out again" : "Cleared" : "Moved"}, with ${also}` : undefined };
    };
    if (r.kind === "due") return go(day ? `“${r.title}” due ${shortDate(day)}` : `“${r.title}” has no due date`, { cards: { [r.id]: day } });
    if (r.kind === "lesson") {
      // Not before its own week: it would sit among the week before's lessons (move the week instead).
      if (day && start && day < start) return { why: `“${r.title}” can’t be before its week starts (${shortDate(start)}). Move “${w.title}” instead.` };
      // Outside its week (after it), it doesn't take the week along.
      const out = !!day && !!start && (day < start || day > addDays(start, 6)), pin = out && !w.date;
      // Nor the lessons in its place in later weeks, which have followed it until now: the next one keeps its day, and leads.
      const li = w.lessons.findIndex((l) => l.id === r.id), heir = out ? course.weeks.slice(wi + 1).map((x) => x.lessons[li]).find((l) => l && dates.get(l.id)) : undefined;
      return go(day ? `“${r.title}” on ${shortDate(day)}` : `“${r.title}” has no day of its own`, { lessons: { [r.id]: day, ...(heir && !heir.date ? { [heir.id]: dates.get(heir.id)!.date } : {}) }, ...(pin ? { weeks: { [w.id]: start } } : {}) });
    }
    if (!day) return go(`“${r.title}” has no day of its own`, { weeks: { [w.id]: null }, lessons: Object.fromEntries(w.lessons.filter((l) => l.date).map((l) => [l.id, null])) });
    // It and everything from it on, by as many days. (Versions of it are the same week.)
    const key = numberIn(w.title)?.toLowerCase(), versions = weekVersions(course.weeks), found = key ? course.weeks.findIndex((x, i) => versions[i] === 1 && numberIn(x.title)?.toLowerCase() === key) : wi, lead = found < 0 ? wi : found;
    // Weeks stay in order.
    const before = course.weeks.slice(0, lead).findLast((x) => starts.has(x.id)), prev = before && starts.get(before.id)!.date;
    if (prev && day < prev) return { why: `“${r.title}” can’t start before “${before.title}” (${shortDate(prev)})` };
    if (!start) return go(`“${r.title}” from ${shortDate(day)}`, { weeks: { [w.id]: day } });
    const by = daysBetween(start, day);
    if (!by) return { label: "", c: {} };
    const c = { weeks: {} as Record<string, string>, lessons: {} as Record<string, string> };
    course.weeks.forEach((x, i) => {
      if (i < lead) return;
      if (x.date || i === lead) c.weeks[x.id] = addDays(x.date ?? starts.get(x.id)!.date, by);
      for (const l of x.lessons) if (l.date) c.lessons[l.id] = addDays(l.date, by);
    });
    return go(`“${r.title}” from ${shortDate(day)}, and what follows`, c);
  };
  /** A row to a day. Whether it could go there. */
  const put = (r: Row, day: string | null): boolean => {
    const p = plan(r, day);
    if ("why" in p) { toast(p.why, { icon: "x", tone: "bad" }); return false; }
    void apply(p.label, p.c, p.note);
    return true;
  };
  const pickDay = (day: string) => {
    if (!armed || !cur) return;
    const was = cur.date;
    if (!put(cur, day)) return;
    // Straight on to the next one without a day (the weeks after a week follow it by themselves); else that was it.
    const i = rows.indexOf(cur), then = !was ? rows.slice(i + 1).find((r) => !r.date && r.kind !== "week") : undefined;
    if (then) { setSel(then.id); toRow(then.id); } else setReady(false);
  };
  // Escape: nothing is chosen any more.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) { setReady(false); setSel(null); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // —— The calendar ——
  /** What's being dragged, and where. */
  const [drag, setDrag] = useState<{ row: Row; x: number; y: number; to: string | null; by: number; back: boolean; why?: string; also: string; tall: number[] } | null>(null);
  const [others, setOthers] = useState<Cal[]>([]);
  useEffect(() => {
    let on = true;
    fetch(`/api/courses?calendar=1&course=${encodeURIComponent(saved.id)}`).then((r) => (r.ok ? r.json() : null)).then((j) => on && setOthers(((j?.calendars ?? []) as Cal[]).filter((c) => c.id !== saved.id && (c.items.length || c.weeks?.length)))).catch(() => {});
    return () => { on = false; };
  }, [saved.id]);
  const [off, setOff] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("schedule-off") ?? "[]"); } catch { return []; } });
  const toggle = (id: string) => setOff((o) => { const n = o.includes(id) ? o.filter((x) => x !== id) : [...o, id]; try { localStorage.setItem("schedule-off", JSON.stringify(n)); } catch { /* only for this visit */ } return n; });
  const tint = (id: string) => TINTS[Math.max(0, others.findIndex((c) => c.id === id)) % TINTS.length];
  const first = `${ym}-01`, days: string[] = [];
  for (let d = addDays(first, -weekday(first)); days.length < 42; d = addDays(d, 1)) days.push(d);
  while (days.length > 28 && days.slice(-7).every((d) => monthOf(d) !== ym)) days.splice(-7);
  // A due date and its lesson are shown together: pressed, pointed at or in hand.
  const [over, setOver] = useState<string | null>(null);
  const shownRow = rows.find((r) => r.id === (drag?.row.id ?? over ?? sel));
  const kin = (r: Row) => !!shownRow && r.id !== shownRow.id && (shownRow.kind === "due" ? r.id === shownRow.lesson : shownRow.kind === "lesson" && r.kind === "due" && r.lesson === shownRow.id);
  const lessonName = (r: Row) => rows.find((x) => x.id === r.lesson && x.kind === "lesson")?.title ?? "";
  const weekRows = rows.filter((r) => r.kind === "week" && r.date);
  type Chip = { key: string; title: string; kind: Kind; row?: Row; cal?: Cal };
  const on = (day: string): Chip[] => [
    // (What's chosen or in hand comes first, so it isn't among the ones left out.)
    ...rows.filter((r) => r.kind !== "week" && r.date === day).map((r) => ({ key: r.id, title: r.title, kind: r.kind, row: r })).sort((a, b) => Number(b.key === drag?.row.id) - Number(a.key === drag?.row.id) || (rows.filter((r) => r.kind !== "week" && r.date === day).length > 4 ? Number(b.key === sel) - Number(a.key === sel) : 0)),
    ...others.filter((c) => !off.includes(c.id)).flatMap((c) => [
      ...(c.weeks ?? []).filter((w) => w.date === day).slice(0, 1).map((w, i) => ({ key: `${c.id}w${i}`, title: w.title, kind: "week" as Kind, cal: c })),
      ...c.items.filter((x) => x.date === day).map((x, i) => ({ key: `${c.id}${i}`, title: x.title, kind: x.kind as Kind, cal: c })),
    ]),
  ];
  const label = new Date(`${first}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  // With the keyboard: one day has the cursor, arrows move it, Enter gives the chosen row that day (or goes to what's on it).
  const [cursor, setCursor] = useState<string | null>(null);
  const at = cursor && days.includes(cursor) ? cursor : cur?.date && days.includes(cur.date) ? cur.date : days.includes(today) && monthOf(today) === ym ? today : first;
  const toDay = (d: string) => { setCursor(d); if (!days.includes(d)) setYm(monthOf(d)); requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cal-day="${d}"]`)?.focus())); };
  const onDayKey = (e: React.KeyboardEvent, day: string) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (by) { e.preventDefault(); toDay(addDays(day, by)); return; }
    if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); toDay(addDays(day, e.key === "PageUp" ? -28 : 28)); return; }
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (narrow) return setPeek(day);
    if (armed) return pickDay(day);
    const r = rows.find((x) => x.date === day && x.kind !== "week") ?? rows.find((x) => x.date === day);
    if (r) list.current?.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(r.id)}"] input`)?.focus();
  };

  /** The day showing everything on it. */
  const [most, setMost] = useState<string | null>(null);
  // Dragging something to a day, from the list or from another day. (A week is held by one of its days: that day goes
  // where it's let go.) From the calendar back to the list: no day of its own.
  const moved = useRef(false), flip = useRef({ at: 0, dir: 0 }), grid = useRef<HTMLDivElement>(null);
  const startDrag = (e: React.PointerEvent, row: Row, grabbed: string | null) => {
    moved.current = false;
    if (readOnly || tap || e.button !== 0 || e.pointerType === "touch" || (e.target as HTMLElement).closest("button")) return;
    // From its date too, unless that's being typed in. (A press without moving puts the cursor there.)
    const box = (e.target as HTMLElement).closest("input");
    if (box && box === document.activeElement) return;
    if (!box) {
      e.preventDefault();
      // (A day being typed is done.)
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    const from = { x: e.clientX, y: e.clientY }, by = grabbed && row.date ? daysBetween(row.date, grabbed) : 0;
    let to: string | null = null, back = false, last: string | null | undefined, tall: number[] = [], why: string | undefined, also = "";
    let x = e.clientX, y = e.clientY;
    const move = (ev: PointerEvent) => {
      if (!moved.current && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
      x = ev.clientX; y = ev.clientY;
      if (box) { box.blur(); window.getSelection()?.removeAllRanges(); ev.preventDefault(); }
      look();
    };
    const look = () => {
      // The month keeps its shape while things move about in it.
      if (!moved.current) { tall = [...(grid.current?.children ?? [])].map((r) => (r.firstElementChild as HTMLElement).offsetHeight); document.body.style.cursor = "grabbing"; }
      moved.current = true;
      const under = document.elementFromPoint(x, y);
      to = under?.closest<HTMLElement>("[data-cal-day]")?.dataset.calDay ?? null;
      back = !!grabbed && row.own && !!under && !!list.current?.contains(under);
      const dir = Number(under?.closest<HTMLElement>("[data-flip]")?.dataset.flip ?? 0);
      if (dir !== flip.current.dir) flip.current = { at: performance.now(), dir };
      const day = to ? addDays(to, -by) : null, key = back ? "back" : day;
      if (key !== last) {
        last = key;
        const p = back ? plan(row, null) : day && day !== row.date ? plan(row, day) : null;
        why = p && "why" in p ? p.why : undefined;
        // (What's further on isn't on the page.)
        const n = p && !("why" in p) ? reach(p.c, row.id) : null, k = row.kind === "week" ? n?.weeks : row.kind === "lesson" ? n?.lessons : 0;
        also = k ? `, and ${k} more ${row.kind}${k === 1 ? "" : "s"}` : "";
        setPreview(p && !("why" in p) ? p.c : null);
      }
      setDrag({ row, x, y, to, by, back, why, also, tall });
    };
    // Held over an arrow, the calendar turns the page.
    const turner = setInterval(() => {
      // Near the window's top or bottom, the page goes along.
      const step = y > innerHeight - 48 ? 14 : y < 64 ? -14 : 0, was = scrollY;
      if (moved.current && step) { window.scrollBy({ top: step, behavior: "instant" }); if (scrollY !== was) look(); }
      if (flip.current.dir && performance.now() - flip.current.at > 450) { flip.current.at = performance.now(); const dir = flip.current.dir; setYm((m) => shiftMonth(m, dir)); }
    }, 40);
    const end = () => { clearInterval(turner); flip.current = { at: 0, dir: 0 }; document.body.style.cursor = ""; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", drop); window.removeEventListener("pointercancel", end); window.removeEventListener("keydown", esc, true); setDrag(null); setPreview(null); };
    const drop = () => {
      end();
      if (!moved.current) { if (!box) choose(row.id, !!grabbed); return; }
      const day = to ? addDays(to, -by) : null;
      if (back) put(row, null);
      else if (day && day !== row.date) { if (put(row, day)) setSel(row.id); }
    };
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); moved.current = true; end(); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", drop); window.addEventListener("pointercancel", end); window.addEventListener("keydown", esc, true);
  };
  const target = drag?.to && !drag.why ? { from: addDays(drag.to, -drag.by), to: drag.row.kind === "week" ? addDays(drag.to, 6 - drag.by) : addDays(drag.to, -drag.by) } : null;

  const focusRow = (i: number, dir: 1 | -1) => {
    for (let k = i + dir; k >= 0 && k < rows.length; k += dir) {
      const el = list.current?.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(rows[k].id)}"] input`);
      if (el) { el.focus(); return; }
    }
  };
  // What "thu" means in a row: the first one from its week's day, for a due date from its lesson's (or the last day above it).
  const near = (i: number) => (rows[i].kind === "week" ? rows[i].date : rows[i].kind === "due" ? dates.get(rows[i].lesson!)?.date : undefined) ?? starts.get(rows[i].week)?.date ?? rows[i].date ?? rows.slice(0, i).reverse().find((r) => r.date)?.date ?? today;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- an element of the page's header, there once it's drawn
  useEffect(() => setSlot(document.getElementById("deck-status")), []);
  const pressed = (id: string) => { choose(id, true); if (!readOnly) setSheet(id); };
  /** The one row Tab stops at; arrows go to the others. */
  const stop = Math.max(0, rows.findIndex((r) => r.id === sel));
  /** A week has its day, and no lesson has one yet. */
  const saving = ahead.length > 0;
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);
  const bare = rows.some((r) => r.kind === "week" && r.date) && rows.some((r) => r.kind === "lesson") && !rows.some((r) => r.kind === "lesson" && r.date);
  const blank = !rows.some((r) => r.date);

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {slot && !readOnly && createPortal(
        <span className="flex items-center">
          <button onClick={undo} disabled={!counts.undo} aria-label="Undo" title="Undo (⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Curl /></button>
          <button onClick={redo} disabled={!counts.redo} aria-label="Redo" title="Redo (⇧⌘Z)" className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Curl flip /></button>
          <span className="ml-1.5 flex items-center gap-1.5 text-[12.5px] text-ink-3" role="status"><span className={`h-1.5 w-1.5 rounded-full ${saving ? "bg-ink-3/50" : "bg-ok"}`} />{saving ? "Saving" : "Saved"}</span>
        </span>, slot)}

      {/* The list. */}
      <div ref={list} aria-label="Schedule" className="order-2 overflow-y-auto rounded-2xl border border-line bg-white lg:sticky lg:top-[4.5rem] lg:order-1 lg:max-h-[calc(100dvh-9.5rem)] lg:w-[18.5rem] lg:flex-none xl:w-[25rem]">
        {rows.map((r, i) => {
          const l = r.kind === "lesson" ? course.weeks.find((w) => w.id === r.week)!.lessons.find((x) => x.id === r.id)! : undefined;
          const cards = l?.modules.some((m) => m.type !== "group"), open = !!l && opened.includes(l.id);
          const gap = r.kind === "week" && gaps.get(r.id), shownGap = gap && rows.find((x) => x.kind === "week" && gaps.get(x.id)?.from === gap.from)?.id === r.id ? gap : undefined;
          return (
            <Fragment key={r.id}>
            {shownGap && <div data-no-class className="flex min-h-[2.2rem] items-center gap-2 border-t border-[#f0f0ec] bg-[repeating-linear-gradient(135deg,#f7f7f5_0_6px,#fcfcfb_6px_12px)] pl-3.5 pr-[1.15rem] text-[12.5px] text-ink-3"><span className="flex-1">No class</span>{dayRange(shownGap.from, shownGap.to)}</div>}
            <div data-row={r.id} data-kin={kin(r) || undefined} onPointerDown={(e) => startDrag(e, r, null)} onClick={(e) => { if (moved.current) { moved.current = false; return; } if ((e.target as HTMLElement).closest("[data-open]")) return; choose(r.id); if (tap && !readOnly) setSheet(r.id); }} aria-selected={sel === r.id}
              className={`group relative flex min-h-[2.6rem] select-none items-center ${readOnly || tap ? "cursor-pointer" : "cursor-grab"} ${drag?.row.id === r.id ? "opacity-50" : ""} gap-2 border-t border-[#f0f0ec] py-1 pr-2.5 text-[13px] first:border-t-0 ${r.kind === "week" ? "pl-3.5 font-semibold" : r.kind === "lesson" ? "pl-7 lg:pl-5 xl:pl-7" : "pl-11 text-ink-2 lg:pl-8 xl:pl-11"} ${sel === r.id ? "bg-[#eef0fb] shadow-[inset_3px_0_#4b56a8]" : kin(r) ? "bg-[#f6f7fd]" : r.kind === "week" ? "bg-[#fafaf8]" : "hover:bg-[#fafaf8]"}`}>
              {!readOnly && !tap && <Grip />}
              {r.kind === "due" && <DueMark />}
              {cards && (
                <button data-open onClick={() => setOpened((o) => (open ? o.filter((x) => x !== r.id) : [...o, r.id]))} tabIndex={i === stop ? 0 : -1} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} the cards of ${r.title}`} title={open ? "Hide its cards" : "Its cards’ due dates"}
                  className={`press -ml-1 -mr-1 grid h-6 w-5 flex-none place-items-center rounded-md text-ink-3 hover:bg-lane hover:text-ink pointer-coarse:h-9 pointer-coarse:w-8 ${tap || open ? "" : "opacity-60 group-hover:opacity-100 focus-visible:opacity-100"}`}><Icon name="chevron" size={11} className={open ? "" : "-rotate-90"} /></button>
              )}
              <span className="min-w-0 flex-1 truncate" title={r.title}>{r.title}</span>
              <DateBox row={r} near={near(i)} readOnly={readOnly} narrow={tap} stop={i === stop} onFocus={() => { if (sel !== r.id || !ready) choose(r.id); }}
                onSet={(day) => { const ok = put(r, day);
                  // (A card without its due date leaves the list, unless its lesson is open: on to the lesson.)
                  if (ok && !day && r.kind === "due" && !tap && !opened.includes(r.lesson!)) setTimeout(() => list.current?.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(r.lesson!)}"] input`)?.focus(), 60);
                  if (ok) show(day ?? undefined); return ok; }} onMove={(d) => focusRow(i, d)} />
            </div>
            </Fragment>
          );
        })}
      </div>

      {/* The month. */}
      <section aria-label="Calendar" className="order-1 min-w-0 flex-1 select-none self-stretch overflow-clip lg:self-start rounded-2xl border border-line bg-white lg:order-2">
        {/* The month, its arrows and the days of the week stay in sight. */}
        <div className="bg-white lg:sticky lg:top-14 lg:z-10">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5">
          <h2 className="min-w-[8.6rem] text-[16px] font-semibold tracking-tight">{label}</h2>
          <button data-flip="-1" onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Previous month" className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="back" size={12} /></button>
          <button data-flip="1" onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Next month" className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="arrow" size={12} /></button>
          {ym !== monthOf(today) && <button onClick={() => setYm(monthOf(today))} className="btn btn-ghost press h-7 px-2.5 text-[12px]">Today</button>}
          {!readOnly && !tap && (blank ? <span className="ml-1 text-[12.5px] text-ink-3">Drag {course.weeks[0]?.title ? `“${course.weeks[0].title}”` : "a week"} to the day it starts</span>
            : bare ? <span className="ml-1 text-[12.5px] text-ink-3">Drag its lessons to their days</span> : null)}
          <span className="flex-1" />
          {others.length > 0 && (
            <span className="-m-1 flex max-w-full gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
              <span className="inline-flex h-7 max-w-[11rem] flex-none items-center gap-1.5 px-1.5 text-[12px] text-ink-2"><span className="h-2 w-2 flex-none rounded-full" style={{ background: INK }} /><span className="truncate">{course.title}</span></span>
              {others.map((c) => (
                <button key={c.id} onClick={() => toggle(c.id)} aria-pressed={!off.includes(c.id)} title={off.includes(c.id) ? `Show ${c.title}` : `Hide ${c.title}`}
                  className={`press inline-flex h-7 max-w-[11rem] flex-none items-center gap-1.5 rounded-full border border-line px-2.5 text-[12px] ${off.includes(c.id) ? "text-ink-3/70" : "text-ink-2"}`}>
                  <span className="h-2 w-2 flex-none rounded-full" style={off.includes(c.id) ? { boxShadow: `inset 0 0 0 1.5px ${tint(c.id)}` } : { background: tint(c.id) }} /><span className="truncate">{c.title}</span>
                </button>
              ))}
            </span>
          )}
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-ink-3">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d} className="pb-1">{d}</span>)}</div>
        </div>
        <div ref={grid} role="grid" aria-label={label} className="grid grid-cols-7" style={drag?.tall.length ? { gridTemplateRows: drag.tall.map((h) => `${h}px`).join(" ") } : undefined}>
          {Array.from({ length: days.length / 7 }, (_, n) => days.slice(n * 7, n * 7 + 7)).map((seven) => <div key={seven[0]} role="row" className="contents">{seven.map((day) => {
            const chips = on(day), wks = weekRows.filter((r) => r.date! <= day && day <= r.end!).reduce<Row[]>((a, r) => (!a.length || r.date! > a[0].date! ? [r] : r.date === a[0].date ? [...a, r] : a), []), wk = wks[0];
            const lit = target ? day >= target.from && day <= target.to : narrow ? day === peek : cur?.date ? day >= cur.date && day <= (cur.end ?? cur.date) : false;
            const gap = wks.length ? undefined : gapList.find((g) => g.from <= day && day <= g.to), opens = wk && (day === wk.date || weekday(day) === 0);
            return (
              <div key={day} data-cal-day={day} role="gridcell" tabIndex={day === at ? 0 : -1} aria-label={[`${shortDate(day)}${armed && cur ? `: put “${cur.title}” here` : ""}`, ...wks.filter((w) => w.date === day).map((w) => `${w.title} starts`), ...(gap ? ["No class"] : []), ...chips.map((c) => `${c.cal ? `${c.cal.title}: ` : ""}${c.title}${c.kind === "due" ? " due" : ""}`)].join(", ")} aria-selected={lit}
                onFocus={(e) => { if (e.target === e.currentTarget) setCursor(day); }}
                onClick={() => { if (narrow) setPeek((p) => (p === day ? null : day)); }} onKeyDown={(e) => { if (e.target === e.currentTarget) onDayKey(e, day); }}
                className={`relative min-w-0 border-l border-t border-[#efefeb] pb-1 [&:nth-child(7n+1)]:border-l-0 h-[3.1rem] lg:h-auto lg:min-h-[6.4rem] ${drag ? "overflow-hidden" : ""} ${lit ? "bg-[#eef0fb]" : monthOf(day) !== ym ? "bg-[#fafaf9]" : ""}`}>
                <span className={`flex items-center justify-center gap-1 px-1.5 pt-1 text-[12px] lg:justify-start ${day === today ? "font-semibold text-ok" : monthOf(day) === ym ? "text-ink-2" : "text-ink-3/60"}`}>
                  {day === today ? <><span className="rounded-full bg-ok px-1.5 text-white">{Number(day.slice(8))}</span><span className="hidden text-[10.5px] xl:inline">Today</span></> : Number(day.slice(8))}
                </span>
                {/* A small screen has dots; pressing a day is the same. */}
                <span className="mt-1 flex flex-wrap items-center justify-center gap-[3px] lg:hidden">
                  {wk && <span className="h-[3px] w-full" style={{ background: INK, opacity: 0.55 }} />}
                  {gap && <span className="h-[3px] w-full bg-[#dededa]" />}
                  {chips.slice(0, 4).map((c) => <span key={c.key} className="h-[5px] w-[5px] rounded-full" style={{ background: c.cal ? tint(c.cal.id) : c.kind === "due" ? "#c27a3f" : INK }} />)}
                </span>
                <span className="hidden flex-col gap-[3px] pt-1 lg:flex">
                  {gap && <span data-no-class className={`block h-[19px] select-none truncate bg-[#efefeb] px-1.5 text-[11px] leading-[19px] text-ink-3 ${day === gap.from ? "ml-1 rounded-l-[6px]" : ""} ${day === gap.to ? "mr-1 rounded-r-[6px]" : ""}`}>{day === gap.from || weekday(day) === 0 ? "No class" : " "}</span>}
                  {wks.map((wk) => (
                    <span key={wk.id} data-chip={wk.id} onPointerDown={(e) => startDrag(e, wk, day)} onClick={(e) => { e.stopPropagation(); if (tap || readOnly) pressed(wk.id); }} title={`${wk.title}${readOnly ? "" : ". Drag to move it and what follows"}`}
                      className={`block h-[19px] select-none truncate px-1.5 text-[11px] font-semibold leading-[19px] text-white ${readOnly || tap ? "cursor-pointer" : "cursor-grab"} ${day === wk.date ? "ml-1 rounded-l-[6px]" : ""} ${day === wk.end ? "mr-1 rounded-r-[6px]" : ""} ${drag?.row.id === wk.id ? (preview ? "opacity-70" : "opacity-40") : ""}`} style={{ background: INK }}>
                      {opens ? wk.title : " "}
                    </span>
                  ))}
                  {chips.slice(0, most === day ? 99 : 4).map((c) => c.cal ? (
                    <span key={c.key} title={`${c.cal.title}: ${c.title}${c.kind === "due" ? " due" : ""}`}
                      className="mx-1 block h-[18px] select-none truncate rounded-[5px] px-1.5 text-[11px] leading-[18px] lg:max-xl:line-clamp-2 lg:max-xl:h-auto lg:max-xl:whitespace-normal lg:max-xl:break-words lg:max-xl:py-px lg:max-xl:leading-[14px]" style={{ color: tint(c.cal.id), background: `${tint(c.cal.id)}${c.kind === "due" ? "0a" : "1c"}`, fontWeight: c.kind === "week" ? 600 : 400 }}>{c.kind === "due" && <DueMark small />}{c.kind === "week" ? c.cal.title : c.title}</span>
                  ) : (
                    <span key={c.key} data-chip={c.key} data-kin={kin(c.row!) || undefined} onPointerEnter={() => setOver(c.key)} onPointerLeave={() => setOver(null)} onPointerDown={(e) => startDrag(e, c.row!, day)} onClick={(e) => { e.stopPropagation(); if (tap || readOnly) pressed(c.key); }} title={`${c.title}${c.kind === "due" ? ` due · ${lessonName(c.row!)}` : ""}`}
                      className={`mx-1 block h-[19px] select-none truncate rounded-[5px] px-1.5 text-[11px] leading-[19px] lg:max-xl:line-clamp-2 lg:max-xl:h-auto lg:max-xl:whitespace-normal lg:max-xl:break-words lg:max-xl:py-px lg:max-xl:leading-[14px] ${readOnly || tap ? "cursor-pointer" : "cursor-grab"} ${c.kind === "due" ? "border border-[#e5cdbb] !leading-[17px] text-[#a0561f]" : "bg-[#e3e6f6] font-medium text-[#3c468f]"} ${sel === c.key ? "ring-2 ring-[#4b56a8]" : kin(c.row!) ? "ring-2 ring-[#4b56a8]/35" : ""} ${drag?.row.id === c.key ? (preview ? "outline-dashed outline-[1.5px] -outline-offset-1 outline-[#4b56a8]" : "opacity-40") : ""}`}>{c.kind === "due" && <DueMark small />}{c.title}</span>
                  ))}
                  {chips.length > 4 && <button onClick={(e) => { e.stopPropagation(); setMost((m) => (m === day ? null : day)); }} className="mx-1 rounded px-1 text-left text-[10.5px] text-ink-3 hover:bg-lane hover:text-ink">{most === day ? "Show less" : `+${chips.length - 4} more`}</button>}
                </span>
              </div>
            );
          })}</div>)}
        </div>
        {/* A small screen: what's on the day pressed. */}
        {narrow && peek && (
          <div className="border-t border-line px-4 py-3" aria-live="polite">
            <p className="text-[13px] font-medium">{shortDate(peek)}</p>
            <ul className="mt-1">
              {[...weekRows.filter((r) => r.date === peek).map((r) => ({ key: r.id, title: r.title, kind: r.kind, row: r as Row | undefined, cal: undefined as Cal | undefined })), ...on(peek)].map((c) => (
                <li key={c.key} className="flex items-center gap-2 py-1.5 text-[13px]">
                  <span className="h-2 w-2 flex-none rounded-full" style={{ background: c.cal ? tint(c.cal.id) : c.kind === "due" ? "#c27a3f" : INK }} />
                  {c.row && !readOnly ? <button className="press min-w-0 flex-1 truncate text-left" onClick={() => { choose(c.row!.id); setSheet(c.row!.id); }}>{c.title}{c.kind === "due" ? " due" : ""}</button> : <span className="min-w-0 flex-1 truncate">{c.title}{c.kind === "due" ? " due" : ""}</span>}
                  {c.cal && <span className="max-w-[45%] flex-none truncate text-[12px] text-ink-3">{c.cal.title}</span>}
                </li>
              ))}
              {!weekRows.some((r) => r.date === peek) && !on(peek).length && <li className="py-1 text-[13px] text-ink-3">{gapList.some((g) => g.from <= peek && peek <= g.to) ? "No class" : "Nothing this day"}</li>}
            </ul>
          </div>
        )}
      </section>
      {(() => {
        const r = tap && !readOnly ? rows.find((x) => x.id === sheet) : undefined;
        return r && <DaySheet key={r.id} row={r} open={monthOf(r.date ?? near(rows.indexOf(r)))} dots={(d) => on(d).length > 0} no={(d) => "why" in plan(r, d)}
          onPick={(d) => { if (put(r, d)) { show(d); setSheet(null); } }} onClear={() => { put(r, null); setSheet(null); }}
          onClose={() => setSheet(null)} />;
      })()}
      {drag && createPortal(
        <span className="pointer-events-none fixed z-[70] flex rotate-[-1.5deg] whitespace-nowrap rounded-[7px] px-2.5 py-1 text-[12px] font-semibold text-white shadow-[0_12px_24px_-10px_rgba(20,20,18,0.5)]" style={{ ...(drag.x > innerWidth * 0.6 ? { right: innerWidth - drag.x + 10 } : { left: drag.x + 10 }), top: drag.y + 8, background: drag.why ? "#b3402f" : drag.row.kind === "due" ? "#a0561f" : INK }}>
          <span className="max-w-[12rem] truncate">{drag.row.title}</span><span className="whitespace-pre">{drag.back ? ` · ${drag.row.auto ? "worked out again" : "no date"}` : drag.why ? " · not before the week before" : target ? ` · ${drag.row.kind === "week" ? dayRange(target.from, target.to) : shortDate(target.from)}${drag.also}` : ""}</span>
        </span>, document.body)}
    </div>
  );
}

const Curl = ({ flip }: { flip?: boolean }) => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>;
/** A little card: something due. */
const Grip = () => <svg width="7" height="12" viewBox="0 0 7 12" fill="currentColor" aria-hidden="true" className="absolute left-1 top-1/2 -translate-y-1/2 text-ink-3 opacity-0 group-hover:opacity-60">{[1.5, 6, 10.5].flatMap((y) => [1.5, 5.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1" />))}</svg>;
const DueMark = ({ small }: { small?: boolean }) => <svg width={small ? 8 : 10} height={small ? 10 : 13} viewBox="0 0 10 13" fill="none" stroke="currentColor" strokeWidth="1.4" className={`flex-none ${small ? "mr-1 inline-block align-[-1px]" : "text-[#c27a3f]"}`} aria-hidden="true"><rect x="0.8" y="0.8" width="8.4" height="11.4" rx="2" /></svg>;

/** A row's day: typed ("dec 10", "thu", "12/10"), taken away (emptied), or shown. Enter goes on to the next row. */
function DateBox({ row, near, readOnly, narrow, stop, onSet, onFocus, onMove }: { row: Row; near: string; readOnly: boolean; narrow: boolean; stop: boolean; onSet: (day: string | null) => boolean; onFocus: () => void; onMove: (dir: 1 | -1) => void }) {
  // What's typed. Until something is, the day as it now stands (it may change while this has the cursor).
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(false);
  // Left by Enter or Escape, which have already dealt with what was typed.
  const dealt = useRef(false);
  // All of it picked until something is typed, also when the day changes under the cursor.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (at && text === null && document.activeElement === box.current) box.current?.select(); }, [at, text, row.date]);
  const [bad, setBad] = useState(0);
  const say = !row.date ? "" : row.kind === "week" && row.end ? dayRange(row.date, row.end) : shortDate(row.date);
  const commit = (): boolean => {
    const t = text?.trim();
    setText(null);
    if (t === undefined) return true;
    if (!t) { if (row.date && row.own) onSet(null); return true; }
    const day = t === (row.date ? shortDate(row.date) : "") ? row.date! : parseDay(t, near);
    if (!day) { setBad((n) => n + 1); toast(`“${t}” isn’t a day. Try “dec 10” or “thu”.`, { icon: "x", tone: "bad" }); return false; }
    // (A day that was worked out and is typed again is meant: it's its own now.)
    if (day !== row.date || !row.own) { if (!onSet(day)) { setBad((n) => n + 1); return false; } }
    return true;
  };
  if (readOnly) return <span className="flex-none text-[12.5px] font-normal text-ink-2">{say || "—"}</span>;
  const placeholder = row.kind === "due" ? "Due date" : "Set date";
  // On a phone a press anywhere on the row opens the sheet.
  if (narrow) return <button aria-label={`Day of ${row.title}${say ? `: ${say}` : ""}`} className={`h-9 w-[8.4rem] flex-none rounded-lg border px-2 text-right text-[12.5px] font-normal ${row.date && row.own ? "border-line bg-white" : "border-transparent"} ${row.early ? "text-bad" : row.date && row.own ? "text-ink" : "text-ink-3"}`}>{say || placeholder}</button>;
  return (
    <span className="group/day relative flex-none">
    {/* Takes away a day of its own: it's worked out again, or it has none. */}
    {row.date && row.own && <button tabIndex={stop ? 0 : -1} aria-label={`${row.auto ? "Work out" : "Clear"} the day of ${row.title}`} title={row.auto ?? "Clear"} onClick={(e) => { e.stopPropagation(); onSet(null); box.current?.focus(); }}
      className="press absolute left-1 top-1/2 z-[1] grid h-5 w-5 -translate-y-1/2 place-items-center rounded-md text-ink-3 opacity-60 hover:bg-lane hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 group-focus-within/day:opacity-100 pointer-coarse:opacity-100"><Icon name={row.auto ? "reset" : "x"} size={11} /></button>}
    <input ref={box} tabIndex={stop ? 0 : -1} title={row.early ? "Due before its lesson" : row.date && !row.own ? row.auto : undefined} key={bad} data-typing={text !== null || undefined} aria-label={`Day of ${row.title}`} value={text ?? (at ? (row.date ? shortDate(row.date) : "") : say)} placeholder={placeholder} size={1} autoComplete="off" spellCheck={false}
      inputMode={typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "none" : undefined}
      onClick={(e) => { e.stopPropagation(); if (text === null) { const el = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); } }}
      onFocus={(e) => { onFocus(); setAt(true); const el = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { setAt(false); if (!dealt.current && text !== null) commit(); dealt.current = false; }}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); const el = e.currentTarget; if (text === null || commit()) { dealt.current = true; el.blur(); onMove(e.shiftKey ? -1 : 1); } }
        else if (e.key === "Escape") { setText(null); dealt.current = true; e.currentTarget.blur(); }
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); onMove(e.key === "ArrowDown" ? 1 : -1); }
      }}
      className={`h-7 w-[7.6rem] flex-none rounded-lg border px-2 text-right text-[12.5px] font-normal outline-none transition-colors placeholder:text-ink-3/60 hover:border-line-strong focus:border-[#4b56a8] focus:bg-white focus:ring-2 focus:ring-[#4b56a8]/15 xl:w-[8.4rem] ${bad ? "shake" : ""} ${row.early ? "text-bad" : row.own && row.date ? "text-ink" : "text-ink-3"} ${row.date ? (row.own ? "border-line bg-white" : "border-transparent bg-transparent") : "border-transparent bg-transparent placeholder:opacity-0 hover:border-line hover:placeholder:opacity-100 focus:placeholder:opacity-100 group-hover:placeholder:opacity-100"}`} />
    </span>
  );
}

/** On a phone: a row's day, picked on a month at the bottom of the screen, or taken away. */
function DaySheet({ row, open, dots, no, onPick, onClear, onClose }: { row: Row; open: string; dots: (day: string) => boolean; /** Days it can't have. */ no: (day: string) => boolean; onPick: (day: string) => void; onClear: () => void; onClose: () => void }) {
  const [ym, setYm] = useState(open), today = localDay();
  const first = `${ym}-01`, days: string[] = [];
  for (let d = addDays(first, -weekday(first)); days.length < 42; d = addDays(d, 1)) days.push(d);
  const box = useRef<HTMLDivElement>(null);
  // The page under it stays still, and Tab stays in it; closed, the cursor is back where it was.
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, over = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.focus();
    return () => { document.body.style.overflow = over; was?.focus?.({ preventScroll: true }); };
  }, []);
  const tab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])], first = all[0], last = all[all.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return createPortal(
    <div className="fade fixed inset-0 z-50 flex items-end bg-ink/25" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} onKeyDown={tab} role="dialog" aria-modal="true" aria-label={`Day of ${row.title}`} className="mx-auto outline-none w-full max-w-lg rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" style={{ animation: "panel-in 0.25s var(--ease-out) both" }}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1"><p className="truncate text-[16px] font-semibold">{row.title}</p><p className="text-[13px] text-ink-3">{row.date ? (row.kind === "week" && row.end ? dayRange(row.date, row.end) : shortDate(row.date)) : "No date"}</p></div>
          {row.date && row.own && <button onClick={onClear} className="btn btn-ghost press h-10 px-3 text-[13px]">{row.auto ? "Work it out" : "Clear"}</button>}
          <button onClick={onClose} aria-label="Close" className="btn btn-quiet press h-10 w-10 justify-center px-0"><Icon name="x" size={16} /></button>
        </div>
        <div className="mt-2 flex items-center">
          <p className="flex-1 text-[14px] font-medium">{new Date(`${first}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })}</p>
          <button onClick={() => setYm(shiftMonth(ym, -1))} aria-label="Month before" className="btn btn-quiet press h-10 w-10 justify-center px-0"><Icon name="back" size={14} /></button>
          <button onClick={() => setYm(shiftMonth(ym, 1))} aria-label="Month after" className="btn btn-quiet press h-10 w-10 justify-center px-0"><Icon name="arrow" size={14} /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-ink-3">{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="grid grid-cols-7">
          {days.map((d) => <button key={d} data-pick={d} disabled={no(d)} onClick={() => onPick(d)} aria-label={shortDate(d)} aria-pressed={d === row.date}
            className={`press relative grid h-11 disabled:opacity-30 place-items-center rounded-xl text-[14px] ${d === row.date ? "bg-[#4b56a8] font-semibold text-white" : row.end && row.date && d > row.date && d <= row.end ? "bg-[#eef0fb]" : d === today ? "font-semibold text-ok" : monthOf(d) === ym ? "" : "text-ink-3/60"}`}>{Number(d.slice(8))}{dots(d) && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-current opacity-50" />}</button>)}
        </div>
      </div>
    </div>, document.body);
}
