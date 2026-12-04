"use client";
// A course as a card, the same on Your courses and wherever an assistant says it made one; and which courses are new to
// this teacher (made since they last looked, by an assistant say): "New" until they open it.
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CourseCover } from "./CourseCover";
import type { Course } from "@/lib/types";
import { prefetchCourse } from "@/lib/client";
import { CARD_SIZE } from "@/lib/cards";

export type CourseTile = { id: string; title: string; subtitle?: string; cover?: Course["cover"]; weeks: number; cards: number; students: number; today?: string | null; toReview?: number; waiting?: number; role?: "owner" | "editor" | "viewer" };
const SIZE = CARD_SIZE.deck;

// ——— New: the courses this browser has seen; the first time, every course there is (so nothing old says New). ———
const KEY = "qh-seen-courses";
const seenSubs = new Set<() => void>();
let seenVer = 0;
function seen(): Set<string> | null {
  try { const s = localStorage.getItem(KEY); return s ? new Set(JSON.parse(s) as string[]) : null; } catch { return null; }
}
function keep(s: Set<string>) { try { localStorage.setItem(KEY, JSON.stringify([...s].slice(-500))); } catch { /* full or blocked: nothing is New */ } seenVer++; seenSubs.forEach((f) => f()); }
/** The courses on Your courses now: the first time, they're all old. */
export function knowCourses(ids: string[]) { if (!seen()) keep(new Set(ids)); }
/** Opened (or seen in full): not New any more. */
export function markCourseSeen(id: string) { const s = seen(); if (s && !s.has(id)) { s.add(id); keep(s); } }
export function useIsNew(id: string): boolean {
  useSyncExternalStore((f) => { seenSubs.add(f); return () => seenSubs.delete(f); }, () => seenVer, () => 0);
  const s = typeof window === "undefined" ? null : seen();
  return !!s && !s.has(id);
}

// ——— Courses changed somewhere else on the page (an assistant made one): Your courses looks again. ———
const changeSubs = new Set<() => void>();
export const coursesChanged = () => { tiles = null; changeSubs.forEach((f) => f()); };
export const onCoursesChanged = (f: () => void) => { changeSubs.add(f); return () => { changeSubs.delete(f); }; };

/** A course, as a card the same shape as every other card on the site. */
export function CourseCard({ c }: { c: CourseTile }) {
  const fresh = useIsNew(c.id);
  return (
    // Pointing at it starts loading the course, so it opens drawn rather than as grey placeholders.
    <Link draggable={false} href={`/teach/${c.id}`} style={{ width: SIZE.w, height: SIZE.h }} onPointerEnter={() => prefetchCourse(c.id)} onFocus={() => prefetchCourse(c.id)} onTouchStart={() => prefetchCourse(c.id)}
      className="group relative flex flex-none flex-col overflow-hidden rounded-[14px] border border-line bg-white text-ink transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-1 hover:shadow-[0_16px_30px_-18px_rgba(20,20,18,0.45)]">
      <span className="pointer-events-none absolute inset-[5px] rounded-[10px] border border-line/70" />
      <span className="relative mx-2.5 mt-2.5 h-[42%] flex-none overflow-hidden rounded-[8px] border border-line/80">
        <CourseCover c={c} />
        {fresh && <span className="absolute left-1.5 top-1.5 rounded-full bg-[#4b56a8] px-2 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">New</span>}
      </span>
      <span className="relative px-3 pt-2.5 text-[14px] font-medium leading-tight line-clamp-2">{c.title}</span>
      {c.subtitle && <span className="relative truncate px-3 pt-0.5 text-[11.5px] text-ink-3">{c.subtitle}</span>}
      <span className="flex-1" />
      <span className="relative flex flex-wrap gap-1 px-3 pb-3 text-[11px]">
        {!!c.toReview && <span className="chip h-5 bg-[#eef3f7] text-[#3d6f91]">{c.toReview} to review</span>}
        {!!c.waiting && <span className="chip h-5 bg-warn/10 text-warn">{c.waiting} waiting</span>}
        {!c.toReview && !c.waiting && <span className="chip h-5">{c.students ? `${c.students} student${c.students === 1 ? "" : "s"}` : "No students yet"}</span>}
        {c.role && c.role !== "owner" && <span className="chip h-5">{c.role === "viewer" ? "Shared · view" : "Shared · edit"}</span>}
      </span>
    </Link>
  );
}

// ——— One course's card by its id (an assistant's "made the course"): the teacher's courses, read once and shared. ———
let tiles: Promise<CourseTile[]> | null = null;
const allTiles = () => (tiles ??= fetch("/api/courses").then((r) => r.json()).then((d) => (d.courses ?? []) as CourseTile[]).catch(() => { tiles = null; return []; }));
export function CourseCardById({ id }: { id: string }) {
  const [c, setC] = useState<CourseTile | null | undefined>(undefined);
  useEffect(() => {
    let off = false;
    const read = () => void allTiles().then((l) => { if (!off) setC(l.find((x) => x.id === id) ?? null); });
    read();
    const stop = onCoursesChanged(read);
    return () => { off = true; stop(); };
  }, [id]);
  if (c === undefined) return <div className="skeleton rounded-[14px]" style={{ width: SIZE.w, height: SIZE.h }} />;
  return c ? <CourseCard c={c} /> : null;
}
