"use client";
// The top of a student's pages (Today, All cards, My board): Questhand (back to all their courses) and the course's name,
// the three places as tabs, and on the right whatever the page puts there (shortcuts, the Inbox, the account).
import Link from "next/link";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/Logo";

export type StudentPlace = "today" | "all" | "board";

/** The bell's sections for a student, each of which can be turned off. */
export const STUDENT_SECTIONS = [
  { id: "feedback", label: "Feedback", hint: "Your teacher looked at your work" },
  { id: "discussion", label: "Discussions", hint: "Replies to you, and @mentions of you" },
  { id: "cards", label: "New cards", hint: "Cards added or dealt to you, and today’s lesson" },
  { id: "reminders", label: "Reminders", hint: "A card due tomorrow, or overdue" },
];
/** A student's note's section, from its id ("d:" a due reminder, "n:" teacher, "r:" feedback, "c:" answers checked, "k:" an answer counted as right, "a:" AI feedback, "m:card#reply" discussion, else new cards). */
export const studentSection = (id: string) => (id.startsWith("d:") ? "reminders" : id.startsWith("n:") ? "teacher" : /^[rcka]:/.test(id) ? "feedback" : id.startsWith("m:") && id.includes("#") ? "discussion" : "cards");

export function StudentTop({ courseId, studentId, title, preview, place, onPlace, children }: {
  courseId: string;
  studentId: string;
  title: string;
  preview?: boolean;
  place: StudentPlace;
  /** On the cards page Today and All cards switch in place; elsewhere they're links to it. */
  onPlace?: (k: "today" | "all") => void;
  children?: ReactNode;
}) {
  const q = preview ? "?preview=1" : "";
  const base = `/learn/${courseId}/${studentId}`;
  const tab = (on: boolean) => `press flex h-8 items-center rounded-[9px] px-3.5 text-[13px] ${on ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Link href="/" aria-label="Questhand: your courses" className="flex flex-none items-center gap-2 text-[13px] font-medium text-ink-2 hover:text-ink">
          <LogoMark size={20} /><span className="max-sm:hidden">Questhand</span>
        </Link>
        <span className="text-line-strong">/</span>
        <span className="min-w-0 truncate text-[14px] font-medium">{title}</span>
      </div>
      <nav aria-label="Your course" className="order-last flex w-full justify-center sm:order-none sm:w-auto">
        <div className="flex gap-1 rounded-xl bg-black/[0.045] p-[3px]">
          {(["today", "all"] as const).map((k) => {
            const label = k === "today" ? "Today" : "All cards";
            return onPlace
              ? <button key={k} onClick={() => onPlace(k)} aria-current={place === k ? "page" : undefined} className={tab(place === k)}>{label}</button>
              : <Link key={k} href={k === "all" ? `${base}?${preview ? "preview=1&" : ""}view=all` : `${base}${q}`} aria-current={place === k ? "page" : undefined} className={tab(place === k)}>{label}</Link>;
          })}
          <Link href={`${base}/board${q}`} aria-current={place === "board" ? "page" : undefined} className={tab(place === "board")}>My board</Link>
        </div>
      </nav>
      <div className="flex flex-1 items-center justify-end gap-2">{children}</div>
    </div>
  );
}
